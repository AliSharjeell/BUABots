import { useEffect, useRef, useState } from "react";
import { Glass } from "glisse";
import { T, useGT } from "gt-react";
import {
  CalculatorIcon,
  CameraIcon,
  Columns2Icon,
  ExternalLinkIcon,
  FolderIcon,
  GlobeIcon,
  HandIcon,
  Maximize2Icon,
  MonitorIcon,
  NotebookPenIcon,
  PlayIcon,
  RefreshCwIcon,
  SquareIcon,
  TerminalIcon,
} from "lucide-react";

import { cn } from "../lib/utils";
import { BotAvatarCanvas } from "./BotAvatarCanvas";
import { useBotStore } from "./botStore";
import { MiniDesktopCursorController } from "./miniDesktopCursor";
import { buabotApi, buabotApiUrl, type BotRecord } from "./types";

function buildLiveNovncUrl(rawUrl: string | undefined, port: number | undefined): string | null {
  const base = rawUrl?.trim() || (port ? `http://127.0.0.1:${port}/vnc.html` : null);
  if (!base) return null;
  try {
    const parsed = new URL(base);
    if (!parsed.searchParams.has("autoconnect")) parsed.searchParams.set("autoconnect", "true");
    if (!parsed.searchParams.has("resize")) parsed.searchParams.set("resize", "scale");
    if (!parsed.searchParams.has("reconnect")) parsed.searchParams.set("reconnect", "true");
    if (!parsed.searchParams.has("show_dot")) parsed.searchParams.set("show_dot", "true");
    return parsed.toString();
  } catch {
    return base;
  }
}

export function MiniDesktopPreview({
  bot,
  isResizing = false,
}: {
  readonly bot: BotRecord;
  readonly isResizing?: boolean;
}) {
  const gt = useGT();
  const startDesktop = useBotStore((s) => s.startDesktop);
  const stopDesktop = useBotStore((s) => s.stopDesktop);
  const refreshBotDesktop = useBotStore((s) => s.refreshBotDesktop);
  const resources = useBotStore((s) => s.resources);
  const busy = useBotStore((s) => Boolean(s.desktopBusyBotIds[bot.id]));

  const stageRef = useRef<HTMLDivElement | null>(null);
  const cursorRef = useRef<MiniDesktopCursorController | null>(null);
  const [viewMode, setViewMode] = useState<"novnc" | "snapshot">("novnc");
  const [urlInput, setUrlInput] = useState(bot.desktop.defaultUrl);
  const [execInput, setExecInput] = useState("");
  const [execOutput, setExecOutput] = useState<string | null>(null);
  const [execBusy, setExecBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [desktopError, setDesktopError] = useState<string | null>(null);
  const [frameKey, setFrameKey] = useState(0);
  const [snapshotTick, setSnapshotTick] = useState(0);

  const desktop = bot.liveDesktop;
  const isRunning = desktop !== null;
  const novncUrl = buildLiveNovncUrl(desktop?.novnc_url, desktop?.novnc_port);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- polls live snapshot frame timestamp while snapshot mode is active
  useEffect(() => {
    if (!isRunning || viewMode !== "snapshot") return;
    const timer = window.setInterval(() => {
      setSnapshotTick((t) => t + 1);
    }, 1800);
    return () => window.clearInterval(timer);
  }, [isRunning, viewMode]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- polls running mini-desktop telemetry (RSS, display, human_needed) while active
  useEffect(() => {
    if (!isRunning) return;
    const timer = window.setInterval(() => {
      void refreshBotDesktop(bot.id);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [bot.id, isRunning, refreshBotDesktop]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mounts the connected agent cursor overlay and subscribes to live agui SSE cursor events while the mini-desktop runs
  useEffect(() => {
    if (!isRunning || !stageRef.current) return;
    const controller = new MiniDesktopCursorController(stageRef.current);
    controller.ensureMounted();
    cursorRef.current = controller;

    const desktopWidth = desktop?.width ?? bot.desktop.width;
    const desktopHeight = desktop?.height ?? bot.desktop.height;
    const sessionName = bot.desktop.sessionName;

    let es: EventSource | null = null;
    try {
      es = new EventSource(buabotApiUrl("/agui/events"));
      es.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data) as {
            readonly type?: string;
            readonly name?: string;
            readonly x?: number;
            readonly y?: number;
            readonly event?: string;
            readonly label?: string;
            readonly key?: string;
            readonly direction?: "up" | "down" | "top" | "bottom" | "element";
          };
          if (parsed.type !== "cursor" || parsed.name !== sessionName) return;
          const pt =
            typeof parsed.x === "number" && typeof parsed.y === "number"
              ? controller.mapDesktopPoint(parsed.x, parsed.y, desktopWidth, desktopHeight)
              : undefined;
          const kind = parsed.event ?? "move";
          if (kind === "click") {
            void controller.animateClick(pt ?? controller.mapDesktopPoint(640, 360, desktopWidth, desktopHeight));
          } else if (kind === "double_click") {
            void controller.animateClick(pt ?? controller.mapDesktopPoint(640, 360, desktopWidth, desktopHeight), {
              clickCount: 2,
            });
          } else if (kind === "right_click") {
            void controller.animateClick(pt ?? controller.mapDesktopPoint(640, 360, desktopWidth, desktopHeight), {
              label: gt("Right Click"),
            });
          } else if (kind === "scroll" || kind === "scroll_up" || kind === "scroll_down") {
            const dir =
              parsed.direction ?? (kind === "scroll_up" ? "up" : "down");
            void controller.animateScroll(dir, pt ? { x: pt.x, y: pt.y } : {});
          } else if (kind === "type" || kind === "fill") {
            void controller.animateTyping(kind, pt, parsed.label);
          } else if (kind === "key") {
            controller.animateKey(parsed.key ?? parsed.label ?? "Enter");
          } else if (kind === "navigate") {
            controller.animateNavigate(parsed.label);
          } else if (kind === "upload") {
            controller.animateUpload(parsed.label);
          } else if (kind === "inspect") {
            controller.animateInspect(parsed.label);
          } else if (kind === "wait") {
            controller.animateWait(900, parsed.label);
          } else if (pt) {
            void controller.moveTo(pt.x, pt.y);
          }
        } catch {
          // Ignore malformed SSE frames.
        }
      };
    } catch {
      // EventSource unavailable in environment.
    }

    return () => {
      es?.close();
      controller.destroy();
      if (cursorRef.current === controller) {
        cursorRef.current = null;
      }
    };
  }, [bot.desktop.height, bot.desktop.sessionName, bot.desktop.width, desktop?.height, desktop?.width, gt, isRunning]);

  const showNotice = (text: string) => {
    setActionNotice(text);
    window.setTimeout(() => {
      setActionNotice((current) => (current === text ? null : current));
    }, 2800);
  };

  const handleStartDesktop = async () => {
    setDesktopError(null);
    try {
      await startDesktop(bot.id);
    } catch (error) {
      setDesktopError(error instanceof Error ? error.message : String(error));
    }
  };

  const handleStopDesktop = async () => {
    setDesktopError(null);
    try {
      await stopDesktop(bot.id);
    } catch (error) {
      setDesktopError(error instanceof Error ? error.message : String(error));
    }
  };

  const triggerSnapshotRefresh = () => {
    cursorRef.current?.setTemporarilyHidden(true);
    setSnapshotTick((t) => t + 1);
    window.setTimeout(() => {
      cursorRef.current?.setTemporarilyHidden(false);
    }, 260);
  };

  const handleOpenUrl = async (event: React.FormEvent) => {
    event.preventDefault();
    const raw = urlInput.trim();
    if (!raw) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    cursorRef.current?.animateNavigate(gt("Opening URL"));
    try {
      await buabotApi.openInDesktop(bot.id, { url: normalized });
      showNotice(gt("Opened {url}", { url: normalized }));
      triggerSnapshotRefresh();
    } catch (error) {
      showNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const handleLaunchApp = async (app: string) => {
    cursorRef.current?.animateInspect(gt("Launch {app}", { app }));
    try {
      await buabotApi.openInDesktop(bot.id, { app });
      showNotice(gt("Launched {app}", { app }));
      triggerSnapshotRefresh();
    } catch (error) {
      showNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const handleTile = async (action: string) => {
    cursorRef.current?.animateInspect(gt("Layout: {action}", { action }));
    try {
      await buabotApi.windowAction(bot.id, action);
      showNotice(gt("Layout: {action}", { action }));
      triggerSnapshotRefresh();
    } catch (error) {
      showNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const handleToggleHuman = async () => {
    try {
      if (desktop?.human_needed) {
        await buabotApi.resumeHuman(bot.id);
        showNotice(gt("Handed control back to bot"));
      } else {
        await buabotApi.needHuman(bot.id, gt("Manual takeover from BUABot"));
        showNotice(gt("Paused bot for human control"));
      }
      await refreshBotDesktop(bot.id);
    } catch (error) {
      showNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const handleExec = async (event: React.FormEvent) => {
    event.preventDefault();
    const command = execInput.trim();
    if (!command) return;
    setExecBusy(true);
    void cursorRef.current?.animateTyping("type", undefined, gt("Exec"));
    try {
      const res = await buabotApi.execInDesktop(bot.id, command);
      const out = [res.stdout, res.stderr].filter(Boolean).join("\n").trim();
      setExecOutput(out || `(exit ${res.returncode ?? 0})`);
      setExecInput("");
      triggerSnapshotRefresh();
    } catch (error) {
      setExecOutput(error instanceof Error ? error.message : String(error));
    } finally {
      setExecBusy(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      {/* Mini-Desktop Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`size-2 shrink-0 rounded-full ${
              !isRunning
                ? "bg-muted-foreground/40"
                : desktop.human_needed
                  ? "bg-warning"
                  : "bg-success"
            }`}
          />
          <MonitorIcon className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate font-mono text-xs font-medium text-foreground">
            {bot.desktop.sessionName}
          </span>
          {desktop?.display ? (
            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">
              {desktop.display}
            </span>
          ) : null}
          {typeof desktop?.rss_mb === "number" ? (
            <span className="hidden rounded bg-muted px-1.5 py-0.5 font-mono text-2xs text-muted-foreground sm:inline">
              {`${Math.round(desktop.rss_mb)} MiB`}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5">
          {isRunning ? (
            <>
              <div className="buabot-glass-segment flex rounded-full p-0.5 text-2xs">
                <button
                  type="button"
                  data-active={viewMode === "novnc" ? "true" : "false"}
                  onClick={() => setViewMode("novnc")}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 font-medium transition-colors",
                    viewMode === "novnc"
                      ? "buabot-glass-pill text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <T>Live VNC</T>
                </button>
                <button
                  type="button"
                  data-active={viewMode === "snapshot" ? "true" : "false"}
                  onClick={() => {
                    setViewMode("snapshot");
                    setSnapshotTick((t) => t + 1);
                  }}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 font-medium transition-colors",
                    viewMode === "snapshot"
                      ? "buabot-glass-pill text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <T>Snapshot</T>
                </button>
              </div>

              <button
                type="button"
                onClick={handleToggleHuman}
                className={cn(
                  "buabot-glass-pill flex items-center gap-1 rounded-full px-2.5 py-1 text-2xs font-medium",
                  desktop.human_needed
                    ? "text-warning-foreground"
                    : "text-foreground/90 hover:text-foreground",
                )}
              >
                <HandIcon className="size-3" />
                {desktop.human_needed ? <T>Hand Back</T> : <T>Take Control</T>}
              </button>

              <button
                type="button"
                aria-label={gt("Reload live desktop view")}
                onClick={() => {
                  setFrameKey((k) => k + 1);
                  setSnapshotTick((t) => t + 1);
                  void refreshBotDesktop(bot.id);
                }}
                className="buabot-glass-pill flex size-7 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
              >
                <RefreshCwIcon className="size-3.5" />
              </button>

              {novncUrl ? (
                <a
                  href={novncUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={gt("Open mini-desktop in external browser")}
                  className="buabot-glass-pill flex size-7 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
                >
                  <ExternalLinkIcon className="size-3.5" />
                </a>
              ) : null}

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStopDesktop()}
                className="buabot-glass-pill flex items-center gap-1 rounded-full px-2.5 py-1 text-2xs font-medium text-destructive disabled:opacity-50"
              >
                <SquareIcon className="size-3" />
                <T>Stop</T>
              </button>
            </>
          ) : (
            <Glass variant="regular" interactive className="rounded-full" style={{ borderRadius: 999 }}>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStartDesktop()}
                className="buabot-glass-pill flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-foreground disabled:opacity-50"
              >
                <PlayIcon className="size-3" />
                {busy ? <T>Booting...</T> : <T>Start Mini-Desktop</T>}
              </button>
            </Glass>
          )}
        </div>
      </div>

      {/* URL + App Launcher + Tiling Bar (when running) */}
      {isRunning ? (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-card/40 px-3 py-1.5">
          <form onSubmit={handleOpenUrl} className="flex min-w-[180px] flex-1 items-center gap-1.5">
            <div className="buabot-glass-segment flex flex-1 items-center gap-1.5 rounded-full px-2.5 py-1">
              <GlobeIcon className="size-3 shrink-0 text-muted-foreground" />
              <input
                type="text"
                value={urlInput}
                onChange={(event) => setUrlInput(event.target.value)}
                placeholder="https://..."
                className="w-full bg-transparent text-xs text-foreground outline-none"
              />
            </div>
            <button
              type="submit"
              className="buabot-glass-pill rounded-full px-2.5 py-1 text-2xs font-medium text-foreground"
            >
              <T>Go</T>
            </button>
          </form>

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={gt("Open Chrome")}
              onClick={() => void handleLaunchApp("chrome")}
              className="buabot-glass-pill flex size-6.5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
            >
              <GlobeIcon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={gt("Open Terminal")}
              onClick={() => void handleLaunchApp("terminal")}
              className="buabot-glass-pill flex size-6.5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
            >
              <TerminalIcon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={gt("Open Files")}
              onClick={() => void handleLaunchApp("files")}
              className="buabot-glass-pill flex size-6.5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
            >
              <FolderIcon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={gt("Open Notes")}
              onClick={() => void handleLaunchApp("notes")}
              className="buabot-glass-pill flex size-6.5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
            >
              <NotebookPenIcon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={gt("Open Calculator")}
              onClick={() => void handleLaunchApp("calculator")}
              className="buabot-glass-pill flex size-6.5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
            >
              <CalculatorIcon className="size-3.5" />
            </button>
            <span className="mx-0.5 h-4 w-px bg-border" />
            <button
              type="button"
              aria-label={gt("Tile two windows")}
              onClick={() => void handleTile("tile-2")}
              className="buabot-glass-pill flex size-6.5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
            >
              <Columns2Icon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={gt("Maximize active window")}
              onClick={() => void handleTile("maximize")}
              className="buabot-glass-pill flex size-6.5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
            >
              <Maximize2Icon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={gt("Refresh snapshot")}
              onClick={() => setSnapshotTick((t) => t + 1)}
              className="buabot-glass-pill flex size-6.5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
            >
              <CameraIcon className="size-3.5" />
            </button>
          </div>
        </div>
      ) : null}

      {actionNotice ? (
        <div className="border-b border-border bg-muted/40 px-3 py-1 text-2xs text-muted-foreground">
          {actionNotice}
        </div>
      ) : null}

      {/* Main Live Mini-Desktop Stage */}
      <div
        ref={stageRef}
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-background"
      >
        {isRunning ? (
          viewMode === "novnc" && novncUrl ? (
            <iframe
              key={`${bot.id}-${frameKey}-${novncUrl}`}
              src={novncUrl}
              title={gt("{name} live mini-desktop", { name: bot.name })}
              className={cn(
                "h-full w-full border-0 bg-black",
                isResizing && "pointer-events-none",
              )}
              sandbox="allow-same-origin allow-scripts allow-forms allow-pointer-lock"
              allow="clipboard-read; clipboard-write"
            />
          ) : (
            <img
              src={buabotApiUrl(
                `/bots/${encodeURIComponent(bot.id)}/desktop/screenshot?max_width=1280&t=${snapshotTick}`,
              )}
              alt={gt("{name} mini-desktop screenshot", { name: bot.name })}
              className="max-h-full max-w-full object-contain"
            />
          )
        ) : (
          <div className="flex max-w-sm flex-col items-center gap-3 px-6 text-center">
            <BotAvatarCanvas avatar={bot.avatar} state={bot.status} size={84} followPointer />
            <h3 className="text-sm font-semibold text-foreground">
              {gt("{name}'s Personal Mini-Desktop", { name: bot.name })}
            </h3>
            {desktopError ? (
              <p className="max-w-xs text-2xs text-destructive">{desktopError}</p>
            ) : null}
            {resources?.mem_available_mb !== undefined && resources?.mem_total_mb !== undefined ? (
              <p className="font-mono text-3xs text-muted-foreground">
                {`${Math.round(resources.mem_available_mb)}/${Math.round(resources.mem_total_mb)} MiB free`}
              </p>
            ) : null}
          </div>
        )}
      </div>

      {/* Bottom Quick Exec Bar (when running) */}
      {isRunning ? (
        <div className="border-t border-border bg-card/70 px-3 py-2">
          {execOutput !== null ? (
            <pre className="mb-2 max-h-24 overflow-auto rounded-md border border-border bg-background p-2 font-mono text-2xs text-foreground">
              {execOutput}
            </pre>
          ) : null}
          <form onSubmit={handleExec} className="flex items-center gap-1.5">
            <TerminalIcon className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              type="text"
              value={execInput}
              onChange={(event) => setExecInput(event.target.value)}
              placeholder={gt("Run command inside {session} (e.g. uname -a)...", {
                session: bot.desktop.sessionName,
              })}
              className="flex-1 bg-transparent font-mono text-xs text-foreground outline-none placeholder:text-muted-foreground"
            />
            <button
              type="submit"
              disabled={execBusy || !execInput.trim()}
              className="buabot-glass-pill rounded-full px-3 py-1 text-2xs font-medium text-foreground disabled:opacity-40"
            >
              {execBusy ? <T>Running...</T> : <T>Exec</T>}
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
