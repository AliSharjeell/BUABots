import { RegistryContext } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import { DEFAULT_SERVER_SETTINGS, EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { RefreshCwIcon } from "lucide-react";
import { useContext, useEffect, useRef, useState } from "react";

import ChatView from "../components/ChatView";
import { useComposerDraftStore } from "../composerDraftStore";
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
  const gt = useGT();
  const registry = useContext(RegistryContext);
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const { environments } = useEnvironments();
  const linkBotThread = useBotStore((s) => s.linkBotThread);
  const pendingPrompt = useBotStore((s) => s.pendingBotPrompts[bot.id] ?? null);
  const consumePendingBotPrompt = useBotStore((s) => s.consumePendingBotPrompt);

  const linkedEnvExists =
    Boolean(bot.linkedEnvironmentId) &&
    environments.some((env) => env.environmentId === bot.linkedEnvironmentId);

  const targetEnvironmentId =
    (linkedEnvExists && bot.linkedEnvironmentId
      ? EnvironmentId.make(bot.linkedEnvironmentId)
      : null) ??
    primaryEnvironmentId ??
    environments[0]?.environmentId ??
    null;

  const shellStatus = useEnvironmentShellStatus(targetEnvironmentId);

  const [localThreadRef, setLocalThreadRef] = useState<{
    readonly environmentId: EnvironmentId;
    readonly threadId: ThreadId;
  } | null>(null);

  const storedThreadRef =
    linkedEnvExists && bot.linkedEnvironmentId && bot.linkedThreadId
      ? scopeThreadRef(
          EnvironmentId.make(bot.linkedEnvironmentId),
          ThreadId.make(bot.linkedThreadId),
        )
      : null;

  const activeThreadRef = localThreadRef ?? storedThreadRef;
  const activeThreadShell = useQuietThreadShell(activeThreadRef);
  const isWorking = activeThreadShell !== null && isThreadWorking(activeThreadShell);

  const [provisioningError, setProvisioningError] = useState<string | null>(null);
  const provisioningInFlightRef = useRef(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- notifies parent workspace when T3 agent thread active state changes so the open-bot-avatar animates
  useEffect(() => {
    onWorkingChange?.(isWorking);
  }, [isWorking, onWorkingChange]);

  const hasLiveReadyThread =
    localThreadRef !== null || (storedThreadRef !== null && activeThreadShell !== null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- injects a lead handoff prompt into the bot's chat composer once its server thread is ready
  useEffect(() => {
    if (!pendingPrompt || !activeThreadRef || !hasLiveReadyThread) return;
    const consumed = consumePendingBotPrompt(bot.id);
    if (consumed) {
      useComposerDraftStore.getState().setPrompt(activeThreadRef, consumed);
    }
  }, [activeThreadRef, bot.id, consumePendingBotPrompt, hasLiveReadyThread, pendingPrompt]);

  const needsProvision =
    targetEnvironmentId !== null &&
    shellStatus === "live" &&
    Boolean(bot.workspacePath) &&
    provisioningError === null &&
    !hasLiveReadyThread;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- provisions a dedicated T3 project and server thread for this bot once the local environment shell is live
  useEffect(() => {
    if (!needsProvision || targetEnvironmentId === null || !bot.workspacePath) return;
    if (provisioningInFlightRef.current) return;
    provisioningInFlightRef.current = true;

    let cancelled = false;
    const workspacePath = bot.workspacePath;

    const provision = async () => {
      setProvisioningError(null);
      try {
        const normalizedTarget = normalizeWorkspacePath(workspacePath);
        const currentProjects = registry.get(environmentProjects.projectsAtom);
        const existingProject =
          currentProjects.find(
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
            throw new Error(gt`Could not create bot workspace project.`);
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
          throw new Error(gt`Could not create bot agent thread.`);
        }

        const nextRef = scopeThreadRef(targetEnvironmentId, threadId);
        if (!cancelled) {
          setLocalThreadRef(nextRef);
        }

        // Persist the linked thread to the BUABot store in the background without blocking ChatView mount.
        void linkBotThread(bot.id, {
          linkedEnvironmentId: targetEnvironmentId,
          linkedProjectId: projectId,
          linkedThreadId: threadId,
        }).catch(() => undefined);
      } catch (error) {
        if (!cancelled) {
          setProvisioningError(error instanceof Error ? error.message : String(error));
        }
      } finally {
        provisioningInFlightRef.current = false;
      }
    };

    void provision();
    return () => {
      cancelled = true;
    };
  }, [
    bot.id,
    bot.linkedProjectId,
    bot.name,
    bot.workspacePath,
    gt,
    linkBotThread,
    needsProvision,
    registry,
    targetEnvironmentId,
  ]);

  if (activeThreadRef !== null && hasLiveReadyThread) {
    return (
      <div
        data-buabot-chat-pane="true"
        className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-background"
      >
        <ChatView
          key={activeThreadRef.threadId}
          environmentId={activeThreadRef.environmentId}
          threadId={activeThreadRef.threadId}
          routeKind="server"
          hideHeader
          placeholderOverride={gt`Message ${bot.name}`}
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
            provisioningInFlightRef.current = false;
            setProvisioningError(null);
          }}
          className="buabot-glass-card flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-foreground"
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
        <T>Connecting workspace...</T>
      </p>
    </div>
  );
}
