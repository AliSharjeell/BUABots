import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import {
  DEFAULT_SERVER_SETTINGS,
  EnvironmentId,
  ProjectId,
  ThreadId,
} from "@t3tools/contracts";
import { T } from "gt-react";
import { RefreshCwIcon } from "lucide-react";
import { useContext, useEffect, useRef, useState } from "react";

import ChatView from "../components/ChatView";
import { newProjectId, newThreadId } from "../lib/utils";
import {
  NO_PROVIDER_MODEL_SELECTION,
  resolveProjectDefaultProviderModelSelection,
} from "../providerInstances";
import { useProjects, useQuietThreadShell } from "../state/entities";
import { useEnvironmentProviders, usePrimaryEnvironmentId } from "../state/environments";
import { projectEnvironment } from "../state/projects";
import { environmentServerConfigsAtom } from "../state/server";
import { useEnvironmentShellStatus } from "../state/shell";
import { threadEnvironment } from "../state/threads";
import { useBotStore } from "./botStore";
import type { BotRecord } from "./types";

function normalizeWorkspacePath(value: string): string {
  return value.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
}

export function BotT3ChatPane({
  bot,
  onWorkingChange,
}: {
  readonly bot: BotRecord;
  readonly onWorkingChange?: (working: boolean) => void;
}) {
  const registry = useContext(RegistryContext);
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const linkBotThread = useBotStore((s) => s.linkBotThread);
  const projects = useProjects();
  const environmentServerConfigs = useAtomValue(environmentServerConfigsAtom);

  const targetEnvironmentId =
    (bot.linkedEnvironmentId ? EnvironmentId.make(bot.linkedEnvironmentId) : null) ??
    primaryEnvironmentId;
  const shellStatus = useEnvironmentShellStatus(targetEnvironmentId);
  const providersByEnv = useEnvironmentProviders();
  const providers = targetEnvironmentId ? (providersByEnv.get(targetEnvironmentId) ?? []) : [];

  const linkedThreadRef =
    bot.linkedEnvironmentId && bot.linkedThreadId
      ? scopeThreadRef(
          EnvironmentId.make(bot.linkedEnvironmentId),
          ThreadId.make(bot.linkedThreadId),
        )
      : null;
  const linkedThreadShell = useQuietThreadShell(linkedThreadRef);
  const isWorking = linkedThreadShell !== null && isThreadWorking(linkedThreadShell);

  const [provisioningError, setProvisioningError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const provisioningRef = useRef<string | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- notifies parent workspace when T3 agent thread active state changes so the open-bot-avatar animates
  useEffect(() => {
    onWorkingChange?.(isWorking);
  }, [isWorking, onWorkingChange]);

  const needsProvision =
    targetEnvironmentId !== null &&
    shellStatus === "live" &&
    Boolean(bot.workspacePath) &&
    (linkedThreadRef === null || linkedThreadShell === null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- provisions a dedicated T3 project and server thread for this bot once the local environment shell is live
  useEffect(() => {
    if (!needsProvision || targetEnvironmentId === null || !bot.workspacePath) return;
    const attemptKey = `${bot.id}:${bot.linkedThreadId ?? "none"}:${retryCount}`;
    if (provisioningRef.current === attemptKey) return;
    provisioningRef.current = attemptKey;

    let cancelled = false;
    const workspacePath = bot.workspacePath;

    const provision = async () => {
      setProvisioningError(null);
      try {
        const normalizedTarget = normalizeWorkspacePath(workspacePath);
        const existingProject =
          projects.find(
            (project) =>
              project.environmentId === targetEnvironmentId &&
              ((bot.linkedProjectId && project.id === bot.linkedProjectId) ||
                normalizeWorkspacePath(project.workspaceRoot) === normalizedTarget),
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
                title: bot.name,
                workspaceRoot: workspacePath,
                createWorkspaceRootIfMissing: true,
              },
            },
            { label: projectEnvironment.create.label, reportFailure: false },
          );
          if (createProjectResult._tag !== "Success") {
            throw new Error("Could not create bot workspace project in T3 server.");
          }
        }

        const serverSettings =
          environmentServerConfigs.get(targetEnvironmentId)?.settings ?? DEFAULT_SERVER_SETTINGS;
        const modelSelection =
          resolveProjectDefaultProviderModelSelection(providers, serverSettings, projectId) ??
          NO_PROVIDER_MODEL_SELECTION;

        const threadId = newThreadId();
        const createThreadResult = await runAtomCommand(
          registry,
          threadEnvironment.create,
          {
            environmentId: targetEnvironmentId,
            input: {
              threadId,
              projectId,
              title: bot.name,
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
          throw new Error("Could not create bot agent thread.");
        }

        if (!cancelled) {
          await linkBotThread(bot.id, {
            linkedEnvironmentId: targetEnvironmentId,
            linkedProjectId: projectId,
            linkedThreadId: threadId,
          });
        }
      } catch (error) {
        if (!cancelled) {
          setProvisioningError(error instanceof Error ? error.message : String(error));
        }
      }
    };

    void provision();
    return () => {
      cancelled = true;
    };
  }, [
    bot.id,
    bot.linkedProjectId,
    bot.linkedThreadId,
    bot.name,
    bot.workspacePath,
    environmentServerConfigs,
    linkBotThread,
    needsProvision,
    projects,
    providers,
    registry,
    retryCount,
    targetEnvironmentId,
  ]);

  if (linkedThreadRef !== null && linkedThreadShell !== null) {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-background">
        <ChatView
          key={linkedThreadRef.threadId}
          environmentId={linkedThreadRef.environmentId}
          threadId={linkedThreadRef.threadId}
          routeKind="server"
          hideHeader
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
            provisioningRef.current = null;
            setRetryCount((c) => c + 1);
          }}
          className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
        >
          <RefreshCwIcon className="size-3.5" />
          <T>Retry Agent Connection</T>
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
      <p className="text-xs text-muted-foreground">
        <T>Connecting bot to Antigravity / Codex / Claude providers...</T>
      </p>
    </div>
  );
}
