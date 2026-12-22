import { useEffect, useRef, useState, type ReactNode } from "react";
import { Glass } from "glisse";
import { T, useGT } from "gt-react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChevronDownIcon,
  GlobeIcon,
  HandIcon,
  MonitorIcon,
  PlayIcon,
  PlusIcon,
  RotateCwIcon,
  SearchIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";

import { cn } from "../lib/utils";
import { BotAvatarCanvas } from "./BotAvatarCanvas";
import { useBotStore } from "./botStore";
import { MiniDesktopCursorController } from "./miniDesktopCursor";
import { WindowsPreview } from "./WindowsPreview";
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
    const isLocalhost =
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "localhost" ||
      parsed.hostname === "::1";
    if (isLocalhost) {
      // Avoid zlib deflate/inflate CPU overhead on loopback while keeping crisp text quality.
      if (!parsed.searchParams.has("compression")) parsed.searchParams.set("compression", "0");
      if (!parsed.searchParams.has("quality")) parsed.searchParams.set("quality", "7");
    }
    return parsed.toString();
  } catch {
    return base;
  }
}

function resolveBrowserOmniboxUrl(rawInput: string): string {
  const value = rawInput.trim();
  if (!value) return "https://www.google.com/";
  if (/^https?:\/\//i.test(value)) return value;
  const looksLikeDomain =
    !/\s/.test(value) &&
    (/^localhost(?::\d+)?(\/.*)?$/i.test(value) ||
      /^\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?(\/.*)?$/.test(value) ||
      /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(\/.*)?$/i.test(value));
  if (looksLikeDomain) return `https://${value}`;
  return `https://www.google.com/search?q=${encodeURIComponent(value)}`;
}

export function MiniDesktopPreview({
  bot,
  isResizing = false,
  headerActions,
  headerDrawer,
}: {
  readonly bot: BotRecord;
  readonly isResizing?: boolean;
  readonly headerActions?: ReactNode;
  readonly headerDrawer?: ReactNode;
}) {
  const gt = useGT();
  const stopDesktop = useBotStore((s) => s.stopDesktop);
  const switchBotRuntimeMode = useBotStore((s) => s.switchBotRuntimeMode);
  const refreshBotDesktop = useBotStore((s) => s.refreshBotDesktop);
  const resources = useBotStore((s) => s.resources);
  const busy = useBotStore((s) => Boolean(s.desktopBusyBotIds[bot.id]));

  const stageRef = useRef<HTMLDivElement | null>(null);
  const cursorRef = useRef<MiniDesktopCursorController | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [liveHudAction, setLiveHudAction] = useState<string | null>(null);
  const [desktopError, setDesktopError] = useState<string | null>(null);
  const [startMenuOpen, setStartMenuOpen] = useState(false);
  const [browserAddress, setBrowserAddress] = useState("");
  const [frameTick, setFrameTick] = useState(0);

  const desktop = bot.liveDesktop;
  const isRunning = desktop !== null;
  const novncUrl = buildLiveNovncUrl(desktop?.novnc_url, desktop?.novnc_port);
  const osPlatform = isRunning
    ? (desktop.os_platform ?? "linux")
    : (bot.desktop.osPlatform ?? "linux");
  const isWslBrowserMode = osPlatform === "linux" && bot.desktop.lite;
  const osLabel =
    osPlatform === "macos-wsm"
      ? "macOS · WSM"
      : osPlatform === "macos-native"
        ? "macOS"
        : osPlatform === "windows-native" || isWslBrowserMode
          ? "Browser"
          : osPlatform === "windows-wacos"
            ? "WacOS"
            : "Desktop";
  const frameWidth = desktop?.width ?? bot.desktop.width;
  const frameHeight = desktop?.height ?? bot.desktop.height;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- poll lightweight 480p/854px JPEG frame for macOS/WSM sessions without noVNC only while tab is visible
  useEffect(() => {
    if (!isRunning || novncUrl || osPlatform === "windows-native") return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setFrameTick((t) => t + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRunning, novncUrl, osPlatform]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- polls running mini-desktop telemetry (RSS, display, human_needed) while active
  useEffect(() => {
    if (!isRunning) return;
    let pending = false;
    const timer = window.setInterval(() => {
      if (document.hidden || pending) return;
      pending = true;
      void refreshBotDesktop(bot.id).finally(() => {
        pending = false;
      });
    }, 15000);
    return () => window.clearInterval(timer);
  }, [bot.id, isRunning, refreshBotDesktop]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mounts the connected agent cursor overlay and subscribes to live agui SSE cursor events while the mini-desktop runs
  useEffect(() => {
    if (!isRunning || !stageRef.current || osPlatform === "windows-native") return;
    const controller = new MiniDesktopCursorController(stageRef.current);
    controller.ensureMounted();
    cursorRef.current = controller;

    const desktopWidth = desktop?.width ?? bot.desktop.width;
    const desktopHeight = desktop?.height ?? bot.desktop.height;
    const sessionName = bot.desktop.sessionName;

    let es: EventSource | null = null;
    let pointerIdleTimer: number | null = null;
    const armPointerIdleHide = () => {
      if (pointerIdleTimer !== null) window.clearTimeout(pointerIdleTimer);
      pointerIdleTimer = window.setTimeout(() => {
        controller.hide();
      }, 2200);
    };

    try {
      es = new EventSource(buabotApiUrl("/agui/events"));
      es.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data) as {
            readonly type?: string;
            readonly name?: string;
            readonly source?: string;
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
          const hudLabel =
            parsed.label ??
            (kind === "key" && parsed.key ? gt`Key: ${parsed.key}` : kind === "move" ? null : kind);
          if (hudLabel) {
            setLiveHudAction(hudLabel);
            if (hudTimerRef.current !== null) window.clearTimeout(hudTimerRef.current);
            hudTimerRef.current = window.setTimeout(() => {
              setLiveHudAction(null);
            }, 3400);
          }

          // When OpenBUA drives the page, its in-page cursor renders at exact DOM click coordinates
          // with its own unified output badge — keep the HUD pill updated without showing a second pointer.
          if (parsed.source === "openbua") {
            controller.hide();
            return;
          }

          armPointerIdleHide();

          if (kind === "click") {
            void controller.animateClick(
              pt ?? controller.mapDesktopPoint(640, 360, desktopWidth, desktopHeight),
              parsed.label ? { label: parsed.label } : {},
            );
          } else if (kind === "double_click") {
            void controller.animateClick(
              pt ?? controller.mapDesktopPoint(640, 360, desktopWidth, desktopHeight),
              { clickCount: 2, ...(parsed.label ? { label: parsed.label } : {}) },
            );
          } else if (kind === "right_click") {
            void controller.animateClick(
              pt ?? controller.mapDesktopPoint(640, 360, desktopWidth, desktopHeight),
              { label: parsed.label ?? gt`Right Click` },
            );
          } else if (kind === "scroll" || kind === "scroll_up" || kind === "scroll_down") {
            const dir = parsed.direction ?? (kind === "scroll_up" ? "up" : "down");
            void controller.animateScroll(dir, {
              ...(pt ? { x: pt.x, y: pt.y } : {}),
              ...(parsed.label ? { label: parsed.label } : {}),
            });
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
      if (pointerIdleTimer !== null) {
        window.clearTimeout(pointerIdleTimer);
        pointerIdleTimer = null;
      }
      if (hudTimerRef.current !== null) {
        window.clearTimeout(hudTimerRef.current);
        hudTimerRef.current = null;
      }
      controller.destroy();
      if (cursorRef.current === controller) {
        cursorRef.current = null;
      }
    };
  }, [
    bot.desktop.height,
    bot.desktop.sessionName,
    bot.desktop.width,
    desktop?.height,
    desktop?.width,
    gt,
    osPlatform,
    isRunning,
  ]);

  const showNotice = (text: string) => {
    setActionNotice(text);
    window.setTimeout(() => {
      setActionNotice((current) => (current === text ? null : current));
    }, 2800);
  };

  const handleStartMode = async (mode: "browser" | "desktop") => {
    setStartMenuOpen(false);
    setDesktopError(null);
    try {
      // Both Browser and Desktop run on the exact same WSL Chromium + shared master profile (60fps noVNC, no cookie expiry).
      if (mode === "browser") {
        await switchBotRuntimeMode(bot.id, "linux", true, {
          lite: true,
          url: bot.desktop.defaultUrl || "https://www.google.com/",
        });
      } else {
        await switchBotRuntimeMode(bot.id, "linux", true, { lite: false });
      }
    } catch (error) {
      setDesktopError(error instanceof Error ? error.message : String(error));
    }
  };

  const sendBrowserKey = (keys: string) => {
    void buabotApi.pressKeyInDesktop(bot.id, keys).catch((err) => {
      showNotice(err instanceof Error ? err.message : String(err));
    });
  };

  const handleBrowserGo = (rawInput: string) => {
    const targetUrl = resolveBrowserOmniboxUrl(rawInput);
    void buabotApi
      .browserNavigateInDesktop(bot.id, targetUrl)
      .catch(() => buabotApi.openInDesktop(bot.id, { url: targetUrl }))
      .catch((err) => {
        showNotice(err instanceof Error ? err.message : String(err));
      });
  };

  const handleStopDesktop = async () => {
    setDesktopError(null);
    try {
      await stopDesktop(bot.id);
    } catch (error) {
      setDesktopError(error instanceof Error ? error.message : String(error));
    }
  };

  const handleToggleHuman = async () => {
    try {
      if (desktop?.human_needed) {
        await buabotApi.resumeHuman(bot.id);
        showNotice(gt`Handed control back to bot`);
      } else {
        await buabotApi.needHuman(bot.id, gt`Manual takeover from BUA Spaces`);
        showNotice(gt`Paused bot for human control`);
      }
      await refreshBotDesktop(bot.id);
    } catch (error) {
      showNotice(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      {/* Unified Single-Row Display Header */}
      <div className="relative z-20 flex items-center justify-between gap-2 border-b border-border px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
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
          <span className="truncate font-mono text-2xs font-medium text-foreground">
            {bot.desktop.sessionName}
          </span>
          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-3xs text-muted-foreground">
            {osLabel}
          </span>
          {typeof desktop?.rss_mb === "number" ? (
            <span className="hidden shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-3xs text-muted-foreground xl:inline">
              {`${Math.round(desktop.rss_mb)} MiB`}
            </span>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {headerActions}
          {isRunning ? (
            <>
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
                disabled={busy}
                onClick={() => void handleStopDesktop()}
                className="buabot-glass-pill flex items-center gap-1 rounded-full px-2.5 py-1 text-2xs font-medium text-destructive disabled:opacity-50"
              >
                <SquareIcon className="size-3" />
                <T>Stop</T>
              </button>
            </>
          ) : (
            <div className="relative">
              <Glass
                variant="regular"
                interactive
                className="rounded-full"
                style={{ borderRadius: 999 }}
              >
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setStartMenuOpen((open) => !open)}
                  className="buabot-glass-pill flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-2xs font-medium text-foreground disabled:opacity-50"
                >
                  <PlayIcon className="size-3" />
                  {busy ? <T>Booting...</T> : <T>Start</T>}
                  <ChevronDownIcon className="size-3 opacity-75" />
                </button>
              </Glass>
              {startMenuOpen ? (
                <div className="absolute top-full right-0 z-50 mt-1.5 w-52 overflow-hidden rounded-xl border border-border bg-popover p-1 shadow-xl">
                  <button
                    type="button"
                    onClick={() => void handleStartMode("browser")}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-muted"
                  >
                    <GlobeIcon className="size-3.5 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <div className="font-medium text-foreground">
                        <T>Browser</T>
                      </div>
                      <div className="text-3xs text-muted-foreground">
                        <T>Fast Chromium with shared logins</T>
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleStartMode("desktop")}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-muted"
                  >
                    <MonitorIcon className="size-3.5 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <div className="font-medium text-foreground">
                        <T>Desktop</T>
                      </div>
                      <div className="text-3xs text-muted-foreground">
                        <T>Full isolated WSL mini-desktop</T>
                      </div>
                    </div>
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {headerDrawer}

      {isRunning && isWslBrowserMode ? (
        <div className="flex shrink-0 items-center gap-1 border-b border-border bg-background px-2 py-1 text-xs">
          <button
            type="button"
            aria-label={gt`Back`}
            onClick={() => sendBrowserKey("alt+Left")}
            className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ArrowLeftIcon className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label={gt`Forward`}
            onClick={() => sendBrowserKey("alt+Right")}
            className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ArrowRightIcon className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label={gt`Reload`}
            onClick={() => sendBrowserKey("ctrl+r")}
            className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <RotateCwIcon className="size-3.5" />
          </button>
          <form
            className="flex min-w-24 flex-1 items-center gap-1.5"
            onSubmit={(event) => {
              event.preventDefault();
              if (browserAddress.trim()) handleBrowserGo(browserAddress);
            }}
          >
            <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-full border border-border bg-muted/60 px-2.5 py-1 focus-within:border-primary/60">
              <SearchIcon className="size-3 shrink-0 text-muted-foreground" />
              <input
                type="text"
                value={browserAddress}
                onChange={(e) => setBrowserAddress(e.target.value)}
                aria-label={gt`Search Google or enter a web address`}
                placeholder={gt`Search Google or type a URL`}
                className="w-full bg-transparent text-2xs text-foreground outline-none placeholder:text-muted-foreground"
              />
            </div>
            <button
              type="submit"
              className="buabot-glass-pill shrink-0 cursor-pointer rounded-full px-2.5 py-1 text-2xs font-medium text-foreground"
            >
              <T>Go</T>
            </button>
          </form>
          <button
            type="button"
            aria-label={gt`New tab`}
            onClick={() => sendBrowserKey("ctrl+t")}
            className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <PlusIcon className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label={gt`Close tab`}
            onClick={() => sendBrowserKey("ctrl+w")}
            className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-3.5" />
          </button>
        </div>
      ) : null}

      {actionNotice ? (
        <div className="border-b border-border bg-muted/40 px-3 py-1 text-2xs text-muted-foreground">
          {actionNotice}
        </div>
      ) : null}

      {/* Full-height Live Mini-Desktop Stage */}
      <div
        ref={stageRef}
        style={isRunning ? { containerType: "size" } : undefined}
        className={cn(
          "relative flex min-h-0 flex-1 items-center justify-center overflow-hidden",
          isRunning ? "bg-black" : "bg-background",
        )}
      >
        {isRunning ? (
          osPlatform === "windows-native" ? (
            <WindowsPreview key={bot.id} id={bot.id} control={!!desktop.human_needed} />
          ) : novncUrl ? (
            <iframe
              key={`${bot.id}-${novncUrl}`}
              src={novncUrl}
              title={gt`${bot.name} live mini-desktop`}
              style={{
                width: `min(100cqw, calc(100cqh * ${frameWidth} / ${frameHeight}))`,
                height: `min(100cqh, calc(100cqw * ${frameHeight} / ${frameWidth}))`,
              }}
              className={cn("border-0 bg-black", isResizing && "pointer-events-none")}
              // oxlint-disable-next-line react/iframe-missing-sandbox -- local noVNC viewer requires both scripts and same-origin for WebSocket canvas
              sandbox="allow-same-origin allow-scripts allow-forms allow-pointer-lock"
              allow="clipboard-read; clipboard-write"
            />
          ) : (
            <img
              src={buabotApiUrl(
                `/bots/${encodeURIComponent(bot.id)}/desktop/screenshot?max_width=854&format=jpeg&t=${frameTick}`,
              )}
              alt={gt`${bot.name} mini-desktop screenshot`}
              className="max-h-full max-w-full object-contain"
            />
          )
        ) : (
          <div className="flex max-w-sm flex-col items-center gap-3 px-6 text-center">
            <BotAvatarCanvas avatar={bot.avatar} state={bot.status} size={84} followPointer />
            <h3 className="text-sm font-semibold text-foreground">
              {gt`${bot.name}'s Personal Mini-Desktop`}
            </h3>
            {desktopError ? (
              <p className="max-w-xs text-2xs text-destructive">{desktopError}</p>
            ) : null}
            {bot.desktop.osPlatform === "macos-wsm" && desktopError ? (
              <button
                type="button"
                onClick={() => {
                  void buabotApi
                    .launchWsmManager()
                    .then(() => showNotice(gt`Opened WSM Manager`))
                    .catch((err) =>
                      showNotice(
                        err instanceof Error ? err.message : gt`Could not open WSM Manager`,
                      ),
                    );
                }}
                className="buabot-glass-pill cursor-pointer rounded-full px-3 py-1 text-2xs font-medium text-foreground transition-colors hover:bg-white/10"
              >
                {gt`Open WSM Manager`}
              </button>
            ) : null}
            {osPlatform !== "windows-native" &&
            resources?.mem_available_mb !== undefined &&
            resources?.mem_total_mb !== undefined ? (
              <p className="font-mono text-3xs text-muted-foreground">
                {`${Math.round(resources.mem_available_mb)}/${Math.round(resources.mem_total_mb)} MiB free`}
              </p>
            ) : null}
          </div>
        )}
        {isRunning && liveHudAction ? (
          <div className="buabot-glass-pill pointer-events-none absolute bottom-3 left-3 z-[2147483646] flex items-center gap-2 rounded-full px-3 py-1 text-2xs font-medium text-foreground shadow-md">
            <span className="size-1.5 rounded-full bg-info" />
            <span className="max-w-[240px] truncate">{liveHudAction}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
