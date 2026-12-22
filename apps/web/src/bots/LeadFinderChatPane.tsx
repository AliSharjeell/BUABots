import { RegistryContext } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import { DEFAULT_SERVER_SETTINGS, EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { Button as GlassButton } from "glisse";
import { T, useGT } from "gt-react";
import { RefreshCwIcon } from "lucide-react";
import { useContext, useEffect, useRef, useState } from "react";

import ChatView from "../components/ChatView";
import { newProjectId, newThreadId } from "../lib/utils";
import {
  NO_PROVIDER_MODEL_SELECTION,
  resolveProjectDefaultProviderModelSelection,
} from "../providerInstances";
import { useQuietThreadShell } from "../state/entities";
import {
  readEnvironmentProviders,
  useEnvironments,
  usePrimaryEnvironmentId,
} from "../state/environments";
import { environmentProjects, projectEnvironment } from "../state/projects";
import { environmentServerConfigsAtom } from "../state/server";
import { useEnvironmentShellStatus } from "../state/shell";
import { threadEnvironment } from "../state/threads";
import { buabotApi, type LeadTabRecord } from "./types";

function normalizePath(value: string): string {
  return value.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
}

export interface LeadFinderThreadRef {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}

export function LeadFinderChatPane({
  tab,
  workspacePath,
  onTabUpdated,
  onWorkingChange,
  onThreadReady,
}: {
  readonly tab: LeadTabRecord;
  readonly workspacePath: string | null;
  readonly onTabUpdated?: (updated: LeadTabRecord) => void;
  readonly onWorkingChange?: (working: boolean) => void;
  readonly onThreadReady?: (ref: LeadFinderThreadRef | null) => void;
}) {
  const gt = useGT();
  const registry = useContext(RegistryContext);
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const { environments } = useEnvironments();

  const [localThreadRef, setLocalThreadRef] = useState<LeadFinderThreadRef | null>(null);
  const [provisioningError, setProvisioningError] = useState<string | null>(null);
  const provisioningRef = useRef(false);

  const linkedEnvExists =
    Boolean(tab.linkedEnvironmentId) &&
    environments.some((env) => env.environmentId === tab.linkedEnvironmentId);

  const targetEnvironmentId =
    (linkedEnvExists && tab.linkedEnvironmentId
      ? EnvironmentId.make(tab.linkedEnvironmentId)
      : null) ??
    primaryEnvironmentId ??
    environments[0]?.environmentId ??
    null;

  const shellStatus = useEnvironmentShellStatus(targetEnvironmentId);

  const storedThreadRef =
    linkedEnvExists && tab.linkedEnvironmentId && tab.linkedThreadId
      ? scopeThreadRef(
          EnvironmentId.make(tab.linkedEnvironmentId),
          ThreadId.make(tab.linkedThreadId),
        )
      : null;

  const activeThreadRef = localThreadRef ?? storedThreadRef;
  const activeThreadShell = useQuietThreadShell(activeThreadRef);
  const isWorking = activeThreadShell !== null && isThreadWorking(activeThreadShell);

  const hasLiveReadyThread =
    localThreadRef !== null || (storedThreadRef !== null && activeThreadShell !== null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- propagates per-tab agent working state to poll live leads updates
  useEffect(() => {
    onWorkingChange?.(isWorking);
  }, [isWorking, onWorkingChange]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- exposes this tab's T3 thread ref so suggestion chips can prefill its composer
  useEffect(() => {
    onThreadReady?.(hasLiveReadyThread ? activeThreadRef : null);
  }, [activeThreadRef, hasLiveReadyThread, onThreadReady]);

  const needsProvision =
    targetEnvironmentId !== null &&
    shellStatus === "live" &&
    Boolean(workspacePath) &&
    provisioningError === null &&
    !hasLiveReadyThread;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- provisions a dedicated T3 thread owned by this Lead Finder tab
  useEffect(() => {
    if (!needsProvision || targetEnvironmentId === null || !workspacePath) return;
    if (provisioningRef.current) return;
    provisioningRef.current = true;

    let cancelled = false;

    const provision = async () => {
      setProvisioningError(null);
      try {
        const normalizedTarget = normalizePath(workspacePath);
        const currentProjects = registry.get(environmentProjects.projectsAtom);
        const existingProject =
          currentProjects.find(
            (project) =>
              project.environmentId === targetEnvironmentId &&
              ((tab.linkedProjectId && project.id === tab.linkedProjectId) ||
                normalizePath(project.workspaceRoot) === normalizedTarget),
          ) ?? null;

        let projectId: ProjectId;
        if (existingProject) {
          projectId = existingProject.id;
        } else {
          projectId = newProjectId();
          const createProjectResult = await runAtomCommand(
            registry,
            projectEnvironment.create,
            {
              environmentId: targetEnvironmentId,
              input: {
                projectId,
                title: gt`Lead Finder`,
                workspaceRoot: workspacePath,
                createWorkspaceRootIfMissing: true,
              },
            },
            { label: projectEnvironment.create.label, reportFailure: false },
          );
          if (createProjectResult._tag !== "Success") {
            throw new Error(gt`Could not create Lead Finder workspace project.`);
          }
        }

        const currentServerConfigs = registry.get(environmentServerConfigsAtom);
        const serverSettings =
          currentServerConfigs.get(targetEnvironmentId)?.settings ?? DEFAULT_SERVER_SETTINGS;
        const currentProviders = readEnvironmentProviders(targetEnvironmentId) ?? [];
        const modelSelection =
          resolveProjectDefaultProviderModelSelection(
            currentProviders,
            serverSettings,
            projectId,
          ) ?? NO_PROVIDER_MODEL_SELECTION;

        const threadId = newThreadId();
        const createThreadResult = await runAtomCommand(
          registry,
          threadEnvironment.create,
          {
            environmentId: targetEnvironmentId,
            input: {
              threadId,
              projectId,
              title: tab.title || gt`Lead Finder`,
              modelSelection,
              runtimeMode: "full-access",
              interactionMode: "default",
              branch: null,
              worktreePath: null,
            },
          },
          { label: threadEnvironment.create.label, reportFailure: false },
        );
        if (createThreadResult._tag !== "Success") {
          throw new Error(gt`Could not create tab chat thread.`);
        }

        const nextRef = scopeThreadRef(targetEnvironmentId, threadId);
        if (!cancelled) {
          setLocalThreadRef(nextRef);
        }

        void buabotApi
          .linkLeadTabThread(tab.id, {
            linkedEnvironmentId: targetEnvironmentId,
            linkedProjectId: projectId,
            linkedThreadId: threadId,
          })
          .then((res) => {
            if (!cancelled) onTabUpdated?.(res.tab);
          })
          .catch(() => undefined);
      } catch (err) {
        if (!cancelled) {
          setProvisioningError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        provisioningRef.current = false;
      }
    };

    void provision();
    return () => {
      cancelled = true;
    };
  }, [
    gt,
    needsProvision,
    onTabUpdated,
    registry,
    tab.id,
    tab.linkedProjectId,
    tab.title,
    targetEnvironmentId,
    workspacePath,
  ]);

  if (activeThreadRef !== null && hasLiveReadyThread) {
    return (
      <div
        data-buabot-lead-chat="true"
        className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-background"
      >
        <ChatView
          key={activeThreadRef.threadId}
          environmentId={activeThreadRef.environmentId}
          threadId={activeThreadRef.threadId}
          routeKind="server"
          hideHeader
          placeholderOverride={gt`Find leads for ${tab.title}...`}
        />
      </div>
    );
  }

  if (provisioningError) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="max-w-sm text-xs text-destructive">{provisioningError}</p>
        <GlassButton
          type="button"
          size="sm"
          icon={<RefreshCwIcon className="size-3.5" />}
          onClick={() => {
            provisioningRef.current = false;
            setProvisioningError(null);
          }}
        >
          <T>Retry Connection</T>
        </GlassButton>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
      <p className="text-xs text-muted-foreground">
        <T>Connecting chat for this tab...</T>
      </p>
    </div>
  );
}
