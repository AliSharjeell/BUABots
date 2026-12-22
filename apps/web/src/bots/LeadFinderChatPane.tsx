import { RegistryContext } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import { DEFAULT_SERVER_SETTINGS, EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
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
import { buabotApi, type LeadFinderWorkspaceRecord } from "./types";

function normalizePath(value: string): string {
  return value.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
}

export interface LeadFinderThreadRef {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}

export function LeadFinderChatPane({
  activeTabTitle,
  onWorkingChange,
  onThreadReady,
}: {
  readonly activeTabTitle: string;
  readonly onWorkingChange?: (working: boolean) => void;
  readonly onThreadReady?: (ref: LeadFinderThreadRef | null) => void;
}) {
  const gt = useGT();
  const registry = useContext(RegistryContext);
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const { environments } = useEnvironments();

  const [workspace, setWorkspace] = useState<LeadFinderWorkspaceRecord | null>(null);
  const [localThreadRef, setLocalThreadRef] = useState<LeadFinderThreadRef | null>(null);
  const [provisioningError, setProvisioningError] = useState<string | null>(null);
  const provisioningRef = useRef(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads the Lead Finder T3 workspace metadata on mount
  useEffect(() => {
    let active = true;
    void buabotApi
      .getLeadWorkspace()
      .then((res) => {
        if (active) setWorkspace(res.workspace);
      })
      .catch((err) => {
        if (active) setProvisioningError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, []);

  const linkedEnvExists =
    Boolean(workspace?.linkedEnvironmentId) &&
    environments.some((env) => env.environmentId === workspace?.linkedEnvironmentId);

  const targetEnvironmentId =
    (linkedEnvExists && workspace?.linkedEnvironmentId
      ? EnvironmentId.make(workspace.linkedEnvironmentId)
      : null) ??
    primaryEnvironmentId ??
    environments[0]?.environmentId ??
    null;

  const shellStatus = useEnvironmentShellStatus(targetEnvironmentId);

  const storedThreadRef =
    linkedEnvExists && workspace?.linkedEnvironmentId && workspace.linkedThreadId
      ? scopeThreadRef(
          EnvironmentId.make(workspace.linkedEnvironmentId),
          ThreadId.make(workspace.linkedThreadId),
        )
      : null;

  const activeThreadRef = localThreadRef ?? storedThreadRef;
  const activeThreadShell = useQuietThreadShell(activeThreadRef);
  const isWorking = activeThreadShell !== null && isThreadWorking(activeThreadShell);

  const hasLiveReadyThread =
    localThreadRef !== null || (storedThreadRef !== null && activeThreadShell !== null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- propagates agent working state to poll live leads table updates
  useEffect(() => {
    onWorkingChange?.(isWorking);
  }, [isWorking, onWorkingChange]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- exposes active T3 thread ref so quick-prompt chips can prefill the composer
  useEffect(() => {
    onThreadReady?.(hasLiveReadyThread ? activeThreadRef : null);
  }, [activeThreadRef, hasLiveReadyThread, onThreadReady]);

  const needsProvision =
    targetEnvironmentId !== null &&
    shellStatus === "live" &&
    Boolean(workspace?.workspacePath) &&
    provisioningError === null &&
    !hasLiveReadyThread;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- provisions a dedicated T3 project and thread for Lead Finder once the environment shell is live
  useEffect(() => {
    if (!needsProvision || targetEnvironmentId === null || !workspace?.workspacePath) return;
    if (provisioningRef.current) return;
    provisioningRef.current = true;

    let cancelled = false;
    const workspacePath = workspace.workspacePath;

    const provision = async () => {
      setProvisioningError(null);
      try {
        const normalizedTarget = normalizePath(workspacePath);
        const currentProjects = registry.get(environmentProjects.projectsAtom);
        const existingProject =
          currentProjects.find(
            (project) =>
              project.environmentId === targetEnvironmentId &&
              ((workspace.linkedProjectId && project.id === workspace.linkedProjectId) ||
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
              title: gt`Lead Finder`,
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
          throw new Error(gt`Could not create Lead Finder chat thread.`);
        }

        const nextRef = scopeThreadRef(targetEnvironmentId, threadId);
        if (!cancelled) {
          setLocalThreadRef(nextRef);
        }

        void buabotApi
          .linkLeadWorkspace({
            linkedEnvironmentId: targetEnvironmentId,
            linkedProjectId: projectId,
            linkedThreadId: threadId,
          })
          .then((res) => {
            if (!cancelled) setWorkspace(res.workspace);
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
    registry,
    targetEnvironmentId,
    workspace?.linkedProjectId,
    workspace?.workspacePath,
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
          placeholderOverride={gt`Find leads for ${activeTabTitle}...`}
        />
      </div>
    );
  }

  if (provisioningError) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="max-w-sm text-xs text-destructive">{provisioningError}</p>
        <button
          type="button"
          onClick={() => {
            provisioningRef.current = false;
            setProvisioningError(null);
          }}
          className="buabot-glass-card flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-foreground"
        >
          <RefreshCwIcon className="size-3.5" />
          <T>Retry Connection</T>
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
      <p className="text-xs text-muted-foreground">
        <T>Connecting Lead Finder chat...</T>
      </p>
    </div>
  );
}
