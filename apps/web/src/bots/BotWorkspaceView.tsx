import { useEffect, useRef, useState } from "react";
import { Glass } from "glisse";
import { T, useGT } from "gt-react";
import {
  BotIcon,
  CheckIcon,
  Columns2Icon,
  GlobeIcon,
  MessageSquareIcon,
  MonitorIcon,
  PlusIcon,
} from "lucide-react";

import { isElectron } from "../env";
import { cn, isMacPlatform } from "../lib/utils";
import { SidebarInset, SidebarTrigger } from "../components/ui/sidebar";
import { BotAvatarCanvas } from "./BotAvatarCanvas";
import { BotT3ChatPane } from "./BotT3ChatPane";
import { useBotStore } from "./botStore";
import { BotComputer } from "./Connections";
import { GmailAccountsView } from "./GmailAccountsView";
import { SpacesOverviewView } from "./SpacesOverviewView";

const DESKTOP_WIDTH_STORAGE_KEY = "buabot:split-desktop-width-pct";
const DEFAULT_DESKTOP_WIDTH_PCT = 52;
const MIN_DESKTOP_WIDTH_PCT = 26;
const MAX_DESKTOP_WIDTH_PCT = 74;

function readStoredDesktopWidthPct(): number {
  try {
    const raw = window.localStorage.getItem(DESKTOP_WIDTH_STORAGE_KEY);
    if (!raw) return DEFAULT_DESKTOP_WIDTH_PCT;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_DESKTOP_WIDTH_PCT;
    return Math.max(MIN_DESKTOP_WIDTH_PCT, Math.min(MAX_DESKTOP_WIDTH_PCT, parsed));
  } catch {
    return DEFAULT_DESKTOP_WIDTH_PCT;
  }
}

function buildAuthNovncUrl(rawUrl: string | undefined, port: number | undefined): string | null {
  const base = rawUrl?.trim() || (port ? `http://127.0.0.1:${port}/vnc.html` : null);
  if (!base) return null;
  try {
    const parsed = new URL(base);
    if (!parsed.searchParams.has("autoconnect")) parsed.searchParams.set("autoconnect", "true");
    if (!parsed.searchParams.has("resize")) parsed.searchParams.set("resize", "scale");
    if (!parsed.searchParams.has("reconnect")) parsed.searchParams.set("reconnect", "true");
    if (!parsed.searchParams.has("show_dot")) parsed.searchParams.set("show_dot", "true");
    if (
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "localhost" ||
      parsed.hostname === "::1"
    ) {
      if (!parsed.searchParams.has("compression")) parsed.searchParams.set("compression", "0");
      if (!parsed.searchParams.has("quality")) parsed.searchParams.set("quality", "7");
    }
    return parsed.toString();
  } catch {
    return base;
  }
}

export function BotWorkspaceView() {
  const gt = useGT();
  const bots = useBotStore((s) => s.bots);
  const selectedBotId = useBotStore((s) => s.selectedBotId);
  const initialized = useBotStore((s) => s.initialized);
  const refreshBots = useBotStore((s) => s.refreshBots);
  const quickCreateBot = useBotStore((s) => s.quickCreateBot);
  const layout = useBotStore((s) => s.workspaceLayout);
  const setLayout = useBotStore((s) => s.setWorkspaceLayout);
  const mainPanelMode = useBotStore((s) => s.mainPanelMode);
  const switchBotRuntimeMode = useBotStore((s) => s.switchBotRuntimeMode);
  const serviceLogin = useBotStore((s) => s.serviceLogin);
  const finishServiceLogin = useBotStore((s) => s.finishServiceLogin);

  const [agentWorking, setAgentWorking] = useState(false);
  const [desktopWidthPct, setDesktopWidthPct] = useState<number>(() =>
    typeof window !== "undefined" ? readStoredDesktopWidthPct() : DEFAULT_DESKTOP_WIDTH_PCT,
  );
  const [isResizing, setIsResizing] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  const handleResizePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const container = splitContainerRef.current;
    if (!container) return;

    setIsResizing(true);
    let latestPct = desktopWidthPct;

    const handleMove = (moveEvent: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rightPixels = rect.right - moveEvent.clientX;
      const nextPct = Math.max(
        MIN_DESKTOP_WIDTH_PCT,
        Math.min(MAX_DESKTOP_WIDTH_PCT, (rightPixels / rect.width) * 100),
      );
      latestPct = Math.round(nextPct * 10) / 10;
      setDesktopWidthPct(latestPct);
    };

    const handleUp = () => {
      setIsResizing(false);
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      try {
        window.localStorage.setItem(DESKTOP_WIDTH_STORAGE_KEY, String(latestPct));
      } catch {
        // Ignore storage errors.
      }
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hydrates initial bots list from the BUABot server API on mount
  useEffect(() => {
    if (!initialized) {
      void refreshBots();
    }
  }, [initialized, refreshBots]);

  const activeBot = bots.find((b) => b.id === selectedBotId) ?? bots[0] ?? null;
  const reserveWindowsControlsInset =
    isElectron && typeof navigator !== "undefined" && !isMacPlatform(navigator.platform);

  if (!initialized) {
    return (
      <SidebarInset role="main" className="h-dvh min-h-0 overflow-hidden">
        <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
          <T>Loading BUA Spaces workspace...</T>
        </div>
      </SidebarInset>
    );
  }

  if (mainPanelMode === "gmail") {
    return <GmailAccountsView />;
  }

  if (mainPanelMode === "spaces") {
    return <SpacesOverviewView />;
  }

  if (mainPanelMode === "auth" && serviceLogin) {
    const authNovncUrl = buildAuthNovncUrl(
      serviceLogin.desktop?.novnc_url,
      serviceLogin.desktop?.novnc_port,
    );
    const frameW = serviceLogin.desktop?.width ?? 1280;
    const frameH = serviceLogin.desktop?.height ?? 800;
    return (
      <SidebarInset role="main" className="flex h-dvh min-h-0 flex-col overflow-hidden">
        <header
          className={cn(
            "flex h-[var(--workspace-topbar-height)] shrink-0 items-center justify-between gap-3 border-b border-border px-4",
            isElectron && "drag-region",
          )}
          style={
            reserveWindowsControlsInset
              ? { paddingInlineEnd: "max(var(--workspace-native-controls-inset), 152px)" }
              : undefined
          }
        >
          <div className="flex min-w-0 items-center gap-2 [-webkit-app-region:no-drag]">
            <div className="md:hidden">
              <SidebarTrigger aria-label={gt`Toggle sidebar`} />
            </div>
            <span className="size-2 shrink-0 rounded-full bg-success" />
            <h1 className="truncate text-sm font-semibold text-foreground">
              {gt`Sign in to ${serviceLogin.label}`}
            </h1>
            <span className="hidden rounded bg-muted px-1.5 py-0.5 font-mono text-3xs text-muted-foreground sm:inline">
              {gt`Shared Auth Space`}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2 [-webkit-app-region:no-drag]">
            <button
              type="button"
              onClick={() => void finishServiceLogin()}
              className="buabot-glass-pill flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-2xs font-medium text-foreground"
            >
              <CheckIcon className="size-3.5 text-success" />
              <T>Done & Sync</T>
            </button>
          </div>
        </header>

        <div
          style={{ containerType: "size" }}
          className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black"
        >
          {serviceLogin.error ? (
            <div className="max-w-md space-y-2 px-6 text-center">
              <p className="text-xs font-medium text-destructive">{serviceLogin.error}</p>
              <p className="text-2xs text-muted-foreground">
                <T>Restart the BUA Spaces server if you recently updated, then try again.</T>
              </p>
            </div>
          ) : authNovncUrl ? (
            <iframe
              key={authNovncUrl}
              src={authNovncUrl}
              title={gt`${serviceLogin.label} sign-in space`}
              style={{
                width: `min(100cqw, calc(100cqh * ${frameW} / ${frameH}))`,
                height: `min(100cqh, calc(100cqw * ${frameH} / ${frameW}))`,
              }}
              className="border-0 bg-black"
              // oxlint-disable-next-line react/iframe-missing-sandbox -- local noVNC viewer requires scripts and same-origin for WebSocket canvas
              sandbox="allow-same-origin allow-scripts allow-forms allow-pointer-lock"
              allow="clipboard-read; clipboard-write"
            />
          ) : (
            <div className="text-xs text-muted-foreground">
              {gt`Starting shared WSL Spaces session for ${serviceLogin.label}...`}
            </div>
          )}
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
            <SidebarTrigger aria-label={gt`Toggle sidebar`} />
          </div>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          <div className="flex size-16 items-center justify-center rounded-2xl border border-border bg-card">
            <BotIcon className="size-8 text-primary" />
          </div>
          <div className="max-w-md space-y-1.5">
            <h1 className="text-lg font-semibold text-foreground">
              <T>Welcome to BUA Spaces</T>
            </h1>
            <p className="text-xs text-muted-foreground">
              <T>Create your first bot to start chatting and using its personal mini-desktop.</T>
            </p>
          </div>
          <Glass
            variant="regular"
            interactive
            className="rounded-full"
            style={{ borderRadius: 999 }}
          >
            <button
              type="button"
              onClick={() => void quickCreateBot()}
              className="buabot-glass-pill flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium text-foreground"
            >
              <PlusIcon className="size-4" />
              <T>Create Your First Bot</T>
            </button>
          </Glass>
        </div>
      </SidebarInset>
    );
  }

  const avatarLiveState = agentWorking ? "working" : activeBot.status;

  return (
    <SidebarInset role="main" className="flex h-dvh min-h-0 flex-col overflow-hidden">
      {/* Top Workspace Header */}
      <header
        className={cn(
          "flex h-[var(--workspace-topbar-height)] shrink-0 items-center justify-between gap-3 border-b border-border px-4",
          isElectron && "drag-region",
        )}
        style={
          reserveWindowsControlsInset
            ? { paddingInlineEnd: "max(var(--workspace-native-controls-inset), 152px)" }
            : undefined
        }
      >
        <div className="flex min-w-0 items-center gap-2.5 [-webkit-app-region:no-drag]">
          <div className="md:hidden">
            <SidebarTrigger aria-label={gt`Toggle sidebar`} />
          </div>
          <BotAvatarCanvas
            avatar={activeBot.avatar}
            state={avatarLiveState}
            size={30}
            followPointer
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-semibold text-foreground">{activeBot.name}</h1>
              {activeBot.role ? (
                <span className="hidden rounded-md bg-muted px-1.5 py-0.5 text-2xs text-muted-foreground sm:inline">
                  {activeBot.role}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 [-webkit-app-region:no-drag]">
          <div className="buabot-glass-segment flex items-center rounded-full p-0.5 text-2xs">
            <button
              type="button"
              data-active={layout === "chat" ? "true" : "false"}
              onClick={() => setLayout("chat")}
              className={cn(
                "flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-colors",
                layout === "chat"
                  ? "buabot-glass-pill text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <MessageSquareIcon className="size-3" />
              <T>Chat</T>
            </button>
            <button
              type="button"
              data-active={layout === "split" ? "true" : "false"}
              onClick={() => setLayout("split")}
              className={cn(
                "flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-colors",
                layout === "split"
                  ? "buabot-glass-pill text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Columns2Icon className="size-3" />
              <T>Split</T>
            </button>
            <button
              type="button"
              data-active={layout === "browser" ? "true" : "false"}
              onClick={() => {
                setLayout("browser");
                void switchBotRuntimeMode(activeBot.id, "windows-native", true);
              }}
              className={cn(
                "flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-colors",
                layout === "browser"
                  ? "buabot-glass-pill text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <GlobeIcon className="size-3" />
              <T>Browser</T>
            </button>
            <button
              type="button"
              data-active={layout === "desktop" ? "true" : "false"}
              onClick={() => {
                setLayout("desktop");
                void switchBotRuntimeMode(activeBot.id, "linux", false);
              }}
              className={cn(
                "flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-colors",
                layout === "desktop"
                  ? "buabot-glass-pill text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <MonitorIcon className="size-3" />
              <T>Desktop</T>
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Body: Real T3 Provider ChatView + Resizable Live Mini-Desktop Preview */}
      <div
        ref={splitContainerRef}
        className={cn("flex min-h-0 flex-1 overflow-hidden", isResizing && "select-none")}
      >
        {layout === "chat" || layout === "split" ? (
          <div
            className="flex min-h-0 min-w-0 flex-1 flex-col"
            style={layout === "split" ? { minWidth: 280 } : undefined}
          >
            <BotT3ChatPane key={activeBot.id} bot={activeBot} onWorkingChange={setAgentWorking} />
          </div>
        ) : null}

        {layout === "split" ? (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={gt`Resize mini-desktop panel width`}
            tabIndex={0}
            onPointerDown={handleResizePointerDown}
            onDoubleClick={() => {
              setDesktopWidthPct(DEFAULT_DESKTOP_WIDTH_PCT);
              try {
                window.localStorage.setItem(
                  DESKTOP_WIDTH_STORAGE_KEY,
                  String(DEFAULT_DESKTOP_WIDTH_PCT),
                );
              } catch {
                // Ignore storage errors.
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft") {
                event.preventDefault();
                setDesktopWidthPct((pct) => Math.min(MAX_DESKTOP_WIDTH_PCT, pct + 3));
              } else if (event.key === "ArrowRight") {
                event.preventDefault();
                setDesktopWidthPct((pct) => Math.max(MIN_DESKTOP_WIDTH_PCT, pct - 3));
              }
            }}
            className={cn(
              "group relative z-10 flex w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-border/60 transition-colors hover:bg-primary/45",
              isResizing && "bg-primary/60",
            )}
          >
            <span
              className={cn(
                "h-10 w-0.5 rounded-full bg-muted-foreground/40 transition-colors group-hover:bg-foreground/75",
                isResizing && "bg-foreground",
              )}
            />
          </div>
        ) : null}

        {layout !== "chat" ? (
          <div
            className="min-h-0 min-w-0 shrink-0"
            style={
              layout === "split" ? { width: `${desktopWidthPct}%`, minWidth: 260 } : { flex: 1 }
            }
          >
            <BotComputer key={activeBot.id} bot={activeBot} isResizing={isResizing} />
          </div>
        ) : null}
      </div>
    </SidebarInset>
  );
}
