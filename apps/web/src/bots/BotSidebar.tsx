import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Glass } from "glisse";
import { T, useGT } from "gt-react";
import {
  PencilIcon,
  PlayIcon,
  PlusIcon,
  SearchIcon,
  SquareIcon,
  Trash2Icon,
} from "lucide-react";

import { isElectron } from "../env";
import { cn } from "../lib/utils";
import { SidebarChromeFooter, SidebarChromeHeader } from "../components/sidebar/SidebarChrome";
import { SidebarContent, useSidebarMobile } from "../components/ui/sidebar";
import { BotAvatarCanvas } from "./BotAvatarCanvas";
import { useBotStore } from "./botStore";

export function BotSidebar() {
  const gt = useGT();
  const navigate = useNavigate();
  const pathname = useLocation({ select: (loc) => loc.pathname });
  const { isMobile, setOpenMobile } = useSidebarMobile();

  const bots = useBotStore((s) => s.bots);
  const selectedBotId = useBotStore((s) => s.selectedBotId);
  const aguiReachable = useBotStore((s) => s.aguiReachable);
  const initialized = useBotStore((s) => s.initialized);
  const desktopBusyBotIds = useBotStore((s) => s.desktopBusyBotIds);
  const refreshBots = useBotStore((s) => s.refreshBots);
  const selectBot = useBotStore((s) => s.selectBot);
  const openCreator = useBotStore((s) => s.openCreator);
  const deleteBot = useBotStore((s) => s.deleteBot);
  const startDesktop = useBotStore((s) => s.startDesktop);
  const stopDesktop = useBotStore((s) => s.stopDesktop);

  const [query, setQuery] = useState("");

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads bots and refreshes live mini-desktop status on a background interval
  useEffect(() => {
    if (!initialized) {
      void refreshBots();
    }
    const timer = window.setInterval(() => {
      void refreshBots(true);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [initialized, refreshBots]);

  const normalizedQuery = query.trim().toLowerCase();
  const filteredBots = normalizedQuery
    ? bots.filter(
        (bot) =>
          bot.name.toLowerCase().includes(normalizedQuery) ||
          bot.role.toLowerCase().includes(normalizedQuery),
      )
    : bots;

  const handleSelectBot = (botId: string) => {
    selectBot(botId);
    if (isMobile) setOpenMobile(false);
    if (pathname !== "/") {
      void navigate({ to: "/" });
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <SidebarChromeHeader isElectron={isElectron} />

      <div className="flex flex-col gap-2 px-2.5 pb-2">
        <Glass
          variant="regular"
          interactive
          className="rounded-xl"
          style={{ borderRadius: 12 }}
        >
          <button
            type="button"
            onClick={() => openCreator(null)}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-sidebar-foreground transition-colors"
          >
            <PlusIcon className="size-3.5" />
            <T>New Bot</T>
          </button>
        </Glass>

        <div className="buabot-glass-card flex items-center gap-2 rounded-lg px-2.5 py-1.5">
          <SearchIcon className="size-3.5 shrink-0 text-sidebar-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={gt("Filter bots...")}
            className="w-full bg-transparent text-xs text-sidebar-foreground outline-none placeholder:text-sidebar-muted-foreground"
          />
        </div>
      </div>

      <SidebarContent className="min-h-0 flex-1 overflow-y-auto">
        <div className="px-2.5 py-1">
          <div className="mb-1.5 flex items-center justify-between px-1">
          <span className="text-3xs font-semibold tracking-wider text-sidebar-muted-foreground uppercase">
            {gt("Bots ({count})", { count: filteredBots.length })}
          </span>
          <span
            className={cn(
              "flex items-center gap-1 text-3xs font-medium",
              aguiReachable ? "text-success-foreground" : "text-sidebar-muted-foreground",
            )}
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                aguiReachable ? "bg-success" : "bg-sidebar-muted-foreground/50",
              )}
            />
            {aguiReachable ? gt("Mini-OS Ready") : gt("Mini-OS Idle")}
          </span>
        </div>

        {filteredBots.length === 0 ? (
          <div className="buabot-glass-card rounded-xl px-3 py-5 text-center text-xs text-sidebar-muted-foreground">
            {bots.length === 0 ? (
              <T>No bots yet. Click New Bot to create one.</T>
            ) : (
              <T>No bots match your filter.</T>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {filteredBots.map((bot) => {
              const active = pathname === "/" && selectedBotId === bot.id;
              const isRunning = bot.liveDesktop !== null;
              const isBusy = Boolean(desktopBusyBotIds[bot.id]);
              return (
                <div
                  key={bot.id}
                  data-active={active ? "true" : "false"}
                  className="buabot-glass-card group relative flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 transition-all"
                  onClick={() => handleSelectBot(bot.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      handleSelectBot(bot.id);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                >
                  <div className="relative shrink-0">
                    <BotAvatarCanvas
                      avatar={bot.avatar}
                      state={bot.status}
                      size={34}
                      still={!active}
                    />
                    <span
                      className={cn(
                        "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-background",
                        !isRunning
                          ? "bg-muted-foreground/45"
                          : bot.liveDesktop?.human_needed
                            ? "bg-warning"
                            : "bg-success",
                      )}
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-sidebar-foreground">
                        {bot.name}
                      </span>
                      {bot.liveDesktop?.display ? (
                        <span className="rounded bg-black/25 px-1 py-0.25 font-mono text-3xs text-sidebar-muted-foreground">
                          {bot.liveDesktop.display}
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-2xs text-sidebar-muted-foreground">{bot.role}</p>
                  </div>

                  <div
                    className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={isBusy}
                      aria-label={isRunning ? gt("Stop mini-desktop") : gt("Start mini-desktop")}
                      onClick={() =>
                        void (isRunning ? stopDesktop(bot.id) : startDesktop(bot.id))
                      }
                      className="flex size-6 items-center justify-center rounded-md text-sidebar-muted-foreground hover:bg-white/10 hover:text-sidebar-foreground disabled:opacity-40"
                    >
                      {isRunning ? (
                        <SquareIcon className="size-3 text-destructive" />
                      ) : (
                        <PlayIcon className="size-3 text-success" />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={gt("Edit bot")}
                      onClick={() => openCreator(bot.id)}
                      className="flex size-6 items-center justify-center rounded-md text-sidebar-muted-foreground hover:bg-white/10 hover:text-sidebar-foreground"
                    >
                      <PencilIcon className="size-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={gt("Delete bot")}
                      onClick={() => void deleteBot(bot.id)}
                      className="flex size-6 items-center justify-center rounded-md text-sidebar-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                    >
                      <Trash2Icon className="size-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </div>
      </SidebarContent>

      <SidebarChromeFooter />
    </div>
  );
}
