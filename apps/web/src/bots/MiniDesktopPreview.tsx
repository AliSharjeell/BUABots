import { useEffect, useState } from "react";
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

import { BotAvatarCanvas } from "./BotAvatarCanvas";
import { useBotStore } from "./botStore";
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

export function MiniDesktopPreview({ bot }: { readonly bot: BotRecord }) {
  const gt = useGT();
  const startDesktop = useBotStore((s) => s.startDesktop);
  const stopDesktop = useBotStore((s) => s.stopDesktop);
  const refreshBotDesktop = useBotStore((s) => s.refreshBotDesktop);
  const aguiReachable = useBotStore((s) => s.aguiReachable);
  const resources = useBotStore((s) => s.resources);
  const busy = useBotStore((s) => Boolean(s.desktopBusyBotIds[bot.id]));

  const [viewMode, setViewMode] = useState<"novnc" | "snapshot">("novnc");
  const [urlInput, setUrlInput] = useState(bot.desktop.defaultUrl);
  const [execInput, setExecInput] = useState("");
  const [execOutput, setExecOutput] = useState<string | null>(null);
  const [execBusy, setExecBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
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

  const showNotice = (text: string) => {
    setActionNotice(text);
    window.setTimeout(() => {
      setActionNotice((current) => (current === text ? null : current));
    }, 2500);
  };

  const handleOpenUrl = async (event: React.FormEvent) => {
    event.preventDefault();
    const raw = urlInput.trim();
    if (!raw) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      await buabotApi.openInDesktop(bot.id, { url: normalized });
      showNotice(gt("Opened {url}", { url: normalized }));
      setSnapshotTick((t) => t + 1);
    } catch (error) {
      showNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const handleLaunchApp = async (app: string) => {
    try {
      await buabotApi.openInDesktop(bot.id, { app });
      showNotice(gt("Launched {app}", { app }));
      setSnapshotTick((t) => t + 1);
    } catch (error) {
      showNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const handleTile = async (action: string) => {
    try {
      await buabotApi.windowAction(bot.id, action);
      showNotice(gt("Layout: {action}", { action }));
      setSnapshotTick((t) => t + 1);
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
    try {
      const res = await buabotApi.execInDesktop(bot.id, command);
      const out = [res.stdout, res.stderr].filter(Boolean).join("\n").trim();
      setExecOutput(out || `(exit ${res.returncode ?? 0})`);
      setExecInput("");
      setSnapshotTick((t) => t + 1);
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

        <div className="flex items-center gap-1">
          {isRunning ? (
            <>
              <div className="flex rounded-md border border-border bg-muted/50 p-0.5 text-2xs">
                <button
                  type="button"
                  onClick={() => setViewMode("novnc")}
                  className={`rounded px-2 py-0.5 font-medium transition-colors ${
                    viewMode === "novnc"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <T>Live VNC</T>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewMode("snapshot");
                    setSnapshotTick((t) => t + 1);
                  }}
                  className={`rounded px-2 py-0.5 font-medium transition-colors ${
                    viewMode === "snapshot"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <T>Snapshot</T>
                </button>
              </div>

              <button
                type="button"
                onClick={handleToggleHuman}
                className={`flex items-center gap-1 rounded-md border px-2 py-1 text-2xs font-medium transition-colors ${
                  desktop.human_needed
                    ? "border-warning/40 bg-warning/15 text-warning-foreground"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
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
                className="flex size-7 items-center justify-center rounded-md border border-border bg-card text-muted-foreground hover:text-foreground"
              >
                <RefreshCwIcon className="size-3.5" />
              </button>

              {novncUrl ? (
                <a
                  href={novncUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={gt("Open mini-desktop in external browser")}
                  className="flex size-7 items-center justify-center rounded-md border border-border bg-card text-muted-foreground hover:text-foreground"
                >
                  <ExternalLinkIcon className="size-3.5" />
                </a>
              ) : null}

              <button
                type="button"
                disabled={busy}
                onClick={() => void stopDesktop(bot.id)}
                className="flex items-center gap-1 rounded-md border border-destructive/30 bg-destructive/10 px-2 py-1 text-2xs font-medium text-destructive hover:bg-destructive/20 disabled:opacity-50"
              >
                <SquareIcon className="size-3" />
                <T>Stop</T>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void startDesktop(bot.id)}
              className="flex items-center gap-1.5 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              <PlayIcon className="size-3" />
              {busy ? <T>Booting...</T> : <T>Start Mini-Desktop</T>}
            </button>
          )}
        </div>
      </div>

      {/* URL + App Launcher + Tiling Bar (when running) */}
      {isRunning ? (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-card/50 px-3 py-1.5">
          <form onSubmit={handleOpenUrl} className="flex min-w-[180px] flex-1 items-center gap-1">
            <div className="flex flex-1 items-center gap-1.5 rounded-md border border-input bg-background px-2 py-1">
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
              className="rounded-md border border-border bg-muted px-2 py-1 text-2xs font-medium text-foreground hover:bg-accent"
            >
              <T>Go</T>
            </button>
          </form>

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={gt("Open Chrome")}
              onClick={() => void handleLaunchApp("chrome")}
              className="flex size-6.5 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground"
            >
              <GlobeIcon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={gt("Open Terminal")}
              onClick={() => void handleLaunchApp("terminal")}
              className="flex size-6.5 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground"
            >
              <TerminalIcon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={gt("Open Files")}
              onClick={() => void handleLaunchApp("files")}
              className="flex size-6.5 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground"
            >
              <FolderIcon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={gt("Open Notes")}
              onClick={() => void handleLaunchApp("notes")}
              className="flex size-6.5 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground"
            >
              <NotebookPenIcon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={gt("Open Calculator")}
              onClick={() => void handleLaunchApp("calculator")}
              className="flex size-6.5 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground"
            >
              <CalculatorIcon className="size-3.5" />
            </button>
            <span className="mx-0.5 h-4 w-px bg-border" />
            <button
              type="button"
              aria-label={gt("Tile two windows")}
              onClick={() => void handleTile("tile-2")}
              className="flex size-6.5 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground"
            >
              <Columns2Icon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={gt("Maximize active window")}
              onClick={() => void handleTile("maximize")}
              className="flex size-6.5 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground"
            >
              <Maximize2Icon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={gt("Refresh snapshot")}
              onClick={() => setSnapshotTick((t) => t + 1)}
              className="flex size-6.5 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground"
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
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-background">
        {isRunning ? (
          viewMode === "novnc" && novncUrl ? (
            <iframe
              key={`${bot.id}-${frameKey}-${novncUrl}`}
              src={novncUrl}
              title={gt("{name} live mini-desktop", { name: bot.name })}
              className="h-full w-full border-0 bg-black"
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
          <div className="flex max-w-sm flex-col items-center gap-4 px-6 text-center">
            <div className="flex size-24 items-center justify-center rounded-2xl border border-border bg-card/80 shadow-lg">
              <BotAvatarCanvas avatar={bot.avatar} state={bot.status} size={76} followPointer />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-foreground">
                {gt("{name}'s Personal Mini-Desktop", { name: bot.name })}
              </h3>
              <p className="text-xs text-muted-foreground">
                <T>
                  Isolated Linux mini-OS (Xvfb, Openbox, Chrome, noVNC) powered by
                  agent-gui-terminal. Watch and interact live without stealing your mouse.
                </T>
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void startDesktop(bot.id)}
              className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50"
            >
              <PlayIcon className="size-3.5" />
              {busy ? <T>Booting mini-desktop...</T> : <T>Boot Mini-Desktop</T>}
            </button>
            <div className="flex flex-wrap items-center justify-center gap-2 text-2xs text-muted-foreground">
              <span className="rounded bg-muted px-2 py-0.5 font-mono">
                {`${bot.desktop.width}x${bot.desktop.height}`}
              </span>
              <span className="rounded bg-muted px-2 py-0.5 font-mono">{bot.desktop.browser}</span>
              <span
                className={`rounded px-2 py-0.5 font-mono ${
                  aguiReachable
                    ? "bg-success/15 text-success-foreground"
                    : "bg-warning/15 text-warning-foreground"
                }`}
              >
                {aguiReachable ? gt("agui online") : gt("agui offline")}
              </span>
            </div>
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
              className="rounded-md border border-border bg-muted px-2.5 py-1 text-2xs font-medium text-foreground hover:bg-accent disabled:opacity-40"
            >
              {execBusy ? <T>Running...</T> : <T>Exec</T>}
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
