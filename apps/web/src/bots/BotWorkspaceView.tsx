import { useEffect, useRef, useState } from "react";
import { T, useGT } from "gt-react";
import {
  ArrowUpIcon,
  BotIcon,
  Columns2Icon,
  MessageSquareIcon,
  MonitorIcon,
  PencilIcon,
  PlusIcon,
} from "lucide-react";

import { isElectron } from "../env";
import { cn } from "../lib/utils";
import { SidebarInset, SidebarTrigger } from "../components/ui/sidebar";
import { BotAvatarCanvas } from "./BotAvatarCanvas";
import { useBotStore } from "./botStore";
import { MiniDesktopPreview } from "./MiniDesktopPreview";
import { buabotApiUrl, type BotRecord } from "./types";

const QUICK_COMMANDS = [
  { label: "/start", cmd: "/start" },
  { label: "/open github", cmd: "/open https://github.com" },
  { label: "/app terminal", cmd: "/app terminal" },
  { label: "/tile tile-2", cmd: "/tile tile-2" },
  { label: "/shot", cmd: "/shot" },
  { label: "/help", cmd: "/help" },
] as const;

function BotChatPane({ bot }: { readonly bot: BotRecord }) {
  const gt = useGT();
  const sendMessage = useBotStore((s) => s.sendMessage);
  const sending = useBotStore((s) => Boolean(s.sendingBotIds[bot.id]));
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  const lastMessageId = bot.messages[bot.messages.length - 1]?.id ?? null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls the DOM message list to the newest message when messages arrive
  useEffect(() => {
    if (lastMessageId !== null) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [lastMessageId]);

  const handleSend = async (textToSend?: string) => {
    const content = (textToSend ?? draft).trim();
    if (!content || sending) return;
    if (textToSend === undefined) setDraft("");
    await sendMessage(bot.id, content);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      {/* Messages timeline */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 scrollbar-gutter-both sm:px-6">
        <div className="mx-auto flex max-w-2xl flex-col gap-4">
          {bot.messages.map((message) => {
            const isUser = message.role === "user";
            const isSystem = message.role === "system";
            return (
              <div
                key={message.id}
                className={cn("flex gap-3", isUser ? "justify-end" : "justify-start")}
              >
                {!isUser ? (
                  <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-border bg-card">
                    <BotAvatarCanvas
                      avatar={bot.avatar}
                      state={bot.status}
                      size={22}
                      still
                    />
                  </div>
                ) : null}
                <div
                  className={cn(
                    "max-w-[85%] space-y-2 rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed",
                    isUser
                      ? "bg-message text-message-foreground"
                      : isSystem
                        ? "border border-destructive/30 bg-destructive/10 text-destructive"
                        : "border border-border bg-card/70 text-foreground",
                  )}
                >
                  <div className="whitespace-pre-wrap break-words text-sm">
                    {message.content}
                  </div>
                  {message.output ? (
                    <pre className="max-h-48 overflow-auto rounded-lg border border-border bg-code p-2.5 font-mono text-2xs text-foreground">
                      {message.output}
                    </pre>
                  ) : null}
                  {message.screenshotUrl ? (
                    <img
                      src={
                        message.screenshotUrl.startsWith("/api/buabot")
                          ? buabotApiUrl(message.screenshotUrl.slice("/api/buabot".length))
                          : message.screenshotUrl
                      }
                      alt={gt("{name} screenshot", { name: bot.name })}
                      className="max-h-56 w-full rounded-lg border border-border object-contain bg-black"
                    />
                  ) : null}
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>
      </div>

      {/* Quick command chips + T3-style floating composer */}
      <div className="shrink-0 px-4 pb-4 pt-2 sm:px-6">
        <div className="mx-auto max-w-2xl space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_COMMANDS.map((item) => (
              <button
                key={item.cmd}
                type="button"
                disabled={sending}
                onClick={() => void handleSend(item.cmd)}
                className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-2xs text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground disabled:opacity-40"
              >
                {item.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleSend();
            }}
            className="flex flex-col rounded-2xl border border-input bg-card shadow-sm transition-colors focus-within:border-primary/60"
          >
            <textarea
              rows={2}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={gt("Message {name} or run /open, /app, /exec, /shot...", {
                name: bot.name,
              })}
              className="w-full resize-none bg-transparent px-3.5 pt-3 pb-1.5 text-sm text-foreground outline-none placeholder:text-placeholder"
            />
            <div className="flex items-center justify-between px-3 pb-2.5">
              <span className="truncate font-mono text-2xs text-muted-foreground">
                {bot.liveDesktop
                  ? `${bot.desktop.sessionName} (${bot.liveDesktop.display ?? "live"})`
                  : `${bot.desktop.sessionName} (${gt("offline")})`}
              </span>
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                aria-label={gt("Send message")}
                className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-35"
              >
                <ArrowUpIcon className="size-4" />
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export function BotWorkspaceView() {
  const gt = useGT();
  const bots = useBotStore((s) => s.bots);
  const selectedBotId = useBotStore((s) => s.selectedBotId);
  const initialized = useBotStore((s) => s.initialized);
  const refreshBots = useBotStore((s) => s.refreshBots);
  const openCreator = useBotStore((s) => s.openCreator);

  const [layout, setLayout] = useState<"split" | "desktop" | "chat">("split");

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hydrates initial bots list from the BUABot server API on mount
  useEffect(() => {
    if (!initialized) {
      void refreshBots();
    }
  }, [initialized, refreshBots]);

  const activeBot = bots.find((b) => b.id === selectedBotId) ?? bots[0] ?? null;

  if (!initialized) {
    return (
      <SidebarInset role="main" className="h-dvh min-h-0 overflow-hidden">
        <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
          <T>Loading BUABot workspace...</T>
        </div>
      </SidebarInset>
    );
  }

  if (!activeBot) {
    return (
      <SidebarInset role="main" className="h-dvh min-h-0 overflow-hidden">
        <div
          className={cn(
            "flex h-[var(--workspace-topbar-height)] shrink-0 items-center border-b border-border px-4",
            isElectron && "drag-region",
          )}
        >
          <div className="flex items-center gap-2 md:hidden">
            <SidebarTrigger aria-label={gt("Toggle sidebar")} />
          </div>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          <div className="flex size-16 items-center justify-center rounded-2xl border border-border bg-card">
            <BotIcon className="size-8 text-primary" />
          </div>
          <div className="max-w-md space-y-1.5">
            <h1 className="text-lg font-semibold text-foreground">
              <T>Welcome to BUABot</T>
            </h1>
            <p className="text-xs text-muted-foreground">
              <T>
                Create your first bot with a custom Open Bot Avatar and its own isolated Linux
                mini-desktop powered by agent-gui-terminal.
              </T>
            </p>
          </div>
          <button
            type="button"
            onClick={() => openCreator(null)}
            className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90"
          >
            <PlusIcon className="size-4" />
            <T>Create Your First Bot</T>
          </button>
        </div>
      </SidebarInset>
    );
  }

  return (
    <SidebarInset role="main" className="flex h-dvh min-h-0 flex-col overflow-hidden">
      {/* Top T3-style Workspace Header */}
      <header
        className={cn(
          "flex h-[var(--workspace-topbar-height)] shrink-0 items-center justify-between gap-3 border-b border-border px-4",
          isElectron && "drag-region",
        )}
        style={
          isElectron ? { paddingInlineEnd: "var(--workspace-native-controls-inset)" } : undefined
        }
      >
        <div className="flex min-w-0 items-center gap-2.5 [-webkit-app-region:no-drag]">
          <div className="md:hidden">
            <SidebarTrigger aria-label={gt("Toggle sidebar")} />
          </div>
          <BotAvatarCanvas
            avatar={activeBot.avatar}
            state={activeBot.status}
            size={30}
            followPointer
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-semibold text-foreground">{activeBot.name}</h1>
              <span className="hidden rounded-md bg-muted px-1.5 py-0.5 text-2xs text-muted-foreground sm:inline">
                {activeBot.role}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 [-webkit-app-region:no-drag]">
          {/* Layout switcher */}
          <div className="flex items-center rounded-lg border border-border bg-muted/40 p-0.5 text-2xs">
            <button
              type="button"
              onClick={() => setLayout("split")}
              className={cn(
                "flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors",
                layout === "split"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Columns2Icon className="size-3" />
              <T>Split</T>
            </button>
            <button
              type="button"
              onClick={() => setLayout("desktop")}
              className={cn(
                "flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors",
                layout === "desktop"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <MonitorIcon className="size-3" />
              <T>Desktop</T>
            </button>
            <button
              type="button"
              onClick={() => setLayout("chat")}
              className={cn(
                "flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors",
                layout === "chat"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <MessageSquareIcon className="size-3" />
              <T>Chat</T>
            </button>
          </div>

          <button
            type="button"
            onClick={() => openCreator(activeBot.id)}
            className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
          >
            <PencilIcon className="size-3" />
            <T>Edit Bot</T>
          </button>
        </div>
      </header>

      {/* Main Split Body: Bot Chat + Live Mini-Desktop Preview */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {layout !== "desktop" ? (
          <div
            className={cn(
              "min-h-0 min-w-0",
              layout === "split" ? "w-[44%] min-w-[300px] border-r border-border" : "flex-1",
            )}
          >
            <BotChatPane bot={activeBot} />
          </div>
        ) : null}

        {layout !== "chat" ? (
          <div className="min-h-0 min-w-0 flex-1">
            <MiniDesktopPreview key={activeBot.id} bot={activeBot} />
          </div>
        ) : null}
      </div>
    </SidebarInset>
  );
}
