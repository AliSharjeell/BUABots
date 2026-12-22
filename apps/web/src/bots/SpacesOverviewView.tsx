import { T, useGT } from "gt-react";
import {
  ArrowLeftIcon,
  GlobeIcon,
  LayoutGridIcon,
  MonitorIcon,
  PlayIcon,
  SquareIcon,
} from "lucide-react";

import { isElectron } from "../env";
import { cn, isMacPlatform } from "../lib/utils";
import { SidebarInset, SidebarTrigger } from "../components/ui/sidebar";
import { BotAvatarCanvas } from "./BotAvatarCanvas";
import { useBotStore } from "./botStore";
import { WindowsPreview } from "./WindowsPreview";
import type { BotRecord } from "./types";

function buildPaneNovncUrl(rawUrl: string | undefined, port: number | undefined): string | null {
  const base = rawUrl?.trim() || (port ? `http://127.0.0.1:${port}/vnc.html` : null);
  if (!base) return null;
  try {
    const parsed = new URL(base);
    if (!parsed.searchParams.has("autoconnect")) parsed.searchParams.set("autoconnect", "true");
    if (!parsed.searchParams.has("resize")) parsed.searchParams.set("resize", "scale");
    if (!parsed.searchParams.has("reconnect")) parsed.searchParams.set("reconnect", "true");
    if (
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "localhost" ||
      parsed.hostname === "::1"
    ) {
      if (!parsed.searchParams.has("compression")) parsed.searchParams.set("compression", "0");
      if (!parsed.searchParams.has("quality")) parsed.searchParams.set("quality", "6");
    }
    return parsed.toString();
  } catch {
    return base;
  }
}

function SpacePaneCard({ bot }: { readonly bot: BotRecord }) {
  const gt = useGT();
  const selectBot = useBotStore((s) => s.selectBot);
  const startDesktop = useBotStore((s) => s.startDesktop);
  const stopDesktop = useBotStore((s) => s.stopDesktop);
  const switchBotRuntimeMode = useBotStore((s) => s.switchBotRuntimeMode);
  const busy = useBotStore((s) => Boolean(s.desktopBusyBotIds[bot.id]));

  const desktop = bot.liveDesktop;
  const isRunning = desktop !== null;
  const isBrowserOnly =
    (isRunning ? desktop.os_platform : bot.desktop.osPlatform) === "windows-native";
  const novncUrl =
    isRunning && !isBrowserOnly ? buildPaneNovncUrl(desktop.novnc_url, desktop.novnc_port) : null;

  return (
    <div className="flex min-h-[290px] flex-col overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <button
          type="button"
          onClick={() => selectBot(bot.id)}
          className="flex min-w-0 cursor-pointer items-center gap-2 text-left hover:opacity-85"
        >
          <BotAvatarCanvas avatar={bot.avatar} state={bot.status} size={24} still />
          <span className="truncate text-xs font-semibold text-foreground">{bot.name}</span>
          <span
            className={cn(
              "size-2 shrink-0 rounded-full",
              isRunning ? "bg-success" : "bg-muted-foreground/40",
            )}
          />
          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-3xs text-muted-foreground">
            {isBrowserOnly ? gt`Browser` : gt`WSL`}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void switchBotRuntimeMode(bot.id, isBrowserOnly ? "linux" : "windows-native", true)
            }
            className="buabot-glass-pill flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-3xs font-medium text-foreground disabled:opacity-50"
          >
            {isBrowserOnly ? (
              <MonitorIcon className="size-2.5" />
            ) : (
              <GlobeIcon className="size-2.5" />
            )}
            {isBrowserOnly ? gt`WSL` : gt`Browser`}
          </button>
          {isRunning ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void stopDesktop(bot.id)}
              className="buabot-glass-pill flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-3xs font-medium text-destructive disabled:opacity-50"
            >
              <SquareIcon className="size-2.5" />
              <T>Stop</T>
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void startDesktop(bot.id)}
              className="buabot-glass-pill flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-3xs font-medium text-foreground disabled:opacity-50"
            >
              <PlayIcon className="size-2.5" />
              {busy ? gt`Booting...` : gt`Start`}
            </button>
          )}
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black/95">
        {isRunning ? (
          isBrowserOnly ? (
            <WindowsPreview key={bot.id} id={bot.id} control={Boolean(desktop.human_needed)} />
          ) : novncUrl ? (
            <iframe
              key={`${bot.id}-${novncUrl}`}
              src={novncUrl}
              title={gt`${bot.name} live space`}
              className="size-full border-0 bg-black"
              // oxlint-disable-next-line react/iframe-missing-sandbox -- local noVNC viewer requires scripts and same-origin for WebSocket canvas
              sandbox="allow-same-origin allow-scripts allow-forms allow-pointer-lock"
              allow="clipboard-read; clipboard-write"
            />
          ) : (
            <span className="text-2xs text-muted-foreground">
              <T>Connecting to space...</T>
            </span>
          )
        ) : (
          <div className="flex flex-col items-center gap-2.5 px-4 text-center">
            <BotAvatarCanvas avatar={bot.avatar} state="idle" size={52} still />
            <p className="text-2xs text-muted-foreground">
              <T>Space sleeping (0 MiB RAM)</T>
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void switchBotRuntimeMode(bot.id, "windows-native", true)}
                className="buabot-glass-pill flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-2xs font-medium text-foreground disabled:opacity-50"
              >
                <GlobeIcon className="size-3" />
                <T>Start Browser</T>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void switchBotRuntimeMode(bot.id, "linux", true)}
                className="buabot-glass-pill flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-2xs font-medium text-foreground disabled:opacity-50"
              >
                <MonitorIcon className="size-3" />
                <T>Start WSL</T>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function SpacesOverviewView() {
  const gt = useGT();
  const bots = useBotStore((s) => s.bots);
  const returnToBotWorkspace = useBotStore((s) => s.returnToBotWorkspace);

  const reserveWindowsControlsInset =
    isElectron && typeof navigator !== "undefined" && !isMacPlatform(navigator.platform);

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
        <div className="flex min-w-0 items-center gap-2.5 [-webkit-app-region:no-drag]">
          <div className="md:hidden">
            <SidebarTrigger aria-label={gt`Toggle sidebar`} />
          </div>
          <button
            type="button"
            onClick={returnToBotWorkspace}
            className="buabot-glass-pill flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-2xs font-medium text-foreground"
          >
            <ArrowLeftIcon className="size-3" />
            <T>Back</T>
          </button>
          <LayoutGridIcon className="size-4 text-primary" />
          <h1 className="truncate text-sm font-semibold text-foreground">
            <T>All Spaces</T>
          </h1>
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-3xs text-muted-foreground">
            {bots.length}
          </span>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {bots.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
            <T>No spaces yet. Click + in the sidebar to create one.</T>
          </div>
        ) : (
          <div className="grid auto-rows-[minmax(320px,1fr)] grid-cols-1 gap-3 lg:grid-cols-2">
            {bots.map((bot) => (
              <SpacePaneCard key={bot.id} bot={bot} />
            ))}
          </div>
        )}
      </div>
    </SidebarInset>
  );
}
