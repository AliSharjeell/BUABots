import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { PencilIcon, PlusIcon, SearchIcon, Trash2Icon } from "lucide-react";

import { isElectron } from "../env";
import { cn } from "../lib/utils";
import { SidebarChromeFooter, SidebarChromeHeader } from "../components/sidebar/SidebarChrome";
import { SidebarContent, useSidebarMobile } from "../components/ui/sidebar";
import { BotAvatarCanvas } from "./BotAvatarCanvas";
import { ServiceLoginTiles } from "./ServiceLoginTiles";
import { useBotStore } from "./botStore";

export function BotSidebar() {
  const gt = useGT();
  const navigate = useNavigate();
  const pathname = useLocation({ select: (loc) => loc.pathname });
  const { isMobile, setOpenMobile } = useSidebarMobile();

  const bots = useBotStore((s) => s.bots);
  const selectedBotId = useBotStore((s) => s.selectedBotId);
  const initialized = useBotStore((s) => s.initialized);
  const refreshBots = useBotStore((s) => s.refreshBots);
  const selectBot = useBotStore((s) => s.selectBot);
  const openCreator = useBotStore((s) => s.openCreator);
  const quickCreateBot = useBotStore((s) => s.quickCreateBot);
  const quickCreating = useBotStore((s) => s.quickCreating);
  const deleteBot = useBotStore((s) => s.deleteBot);

  const [query, setQuery] = useState("");

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads bots and refreshes live mini-desktop status on a background interval
  useEffect(() => {
    if (!initialized) {
      void refreshBots();
    }
    let pending = false;
    const refresh = () => {
      if (document.hidden || pending) return;
      pending = true;
      void refreshBots(true).finally(() => {
        pending = false;
      });
    };
    const timer = window.setInterval(refresh, 8000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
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

      <div className="flex items-center gap-1.5 px-2.5 pb-2">
        <div className="buabot-glass-card flex min-w-0 flex-1 items-center gap-2 rounded-full px-3 py-1.5">
          <SearchIcon className="size-3.5 shrink-0 text-sidebar-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={gt`Search`}
            className="w-full bg-transparent text-xs text-sidebar-foreground outline-none placeholder:text-sidebar-muted-foreground"
          />
        </div>

        <button
          type="button"
          disabled={quickCreating}
          onClick={() => {
            void quickCreateBot().then(() => {
              if (isMobile) setOpenMobile(false);
              if (pathname !== "/") void navigate({ to: "/" });
            });
          }}
          aria-label={gt`New Bot`}
          className="buabot-glass-card flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-sidebar-foreground transition-colors disabled:opacity-50"
        >
          <PlusIcon className="size-4" />
        </button>
      </div>

      <ServiceLoginTiles />

      <SidebarContent className="min-h-0 flex-1 overflow-y-auto">
        <div className="px-2.5 py-1">
          {filteredBots.length === 0 ? (
            <div className="rounded-xl px-3 py-5 text-center text-xs text-sidebar-muted-foreground">
              {bots.length === 0 ? (
                <T>No bots yet. Click New Bot to create one.</T>
              ) : (
                <T>No bots match your search.</T>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              {filteredBots.map((bot) => {
                const active = pathname === "/" && selectedBotId === bot.id;
                const isRunning = bot.liveDesktop !== null;
                return (
                  <div
                    key={bot.id}
                    data-active={active ? "true" : "false"}
                    className={cn(
                      "group relative flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 transition-all",
                      active
                        ? "buabot-glass-card"
                        : "border border-transparent bg-transparent hover:bg-white/6",
                    )}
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
                      </div>
                      {bot.role ? (
                        <p className="truncate text-2xs text-sidebar-muted-foreground">
                          {bot.role}
                        </p>
                      ) : null}
                    </div>

                    <div
                      className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <button
                        type="button"
                        aria-label={gt`Edit bot`}
                        onClick={() => openCreator(bot.id)}
                        className="flex size-6 items-center justify-center rounded-md text-sidebar-muted-foreground hover:bg-white/10 hover:text-sidebar-foreground"
                      >
                        <PencilIcon className="size-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={gt`Delete bot`}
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

      <SidebarChromeFooter isElectron={isElectron} />
    </div>
  );
}
