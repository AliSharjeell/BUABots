import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Button as GlassButton, Glass, SearchField } from "glisse";
import { T, useGT } from "gt-react";
import {
  KeyRoundIcon,
  LayoutGridIcon,
  MailIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  UsersIcon,
} from "lucide-react";

import { isElectron } from "../env";
import { cn } from "../lib/utils";
import { SidebarChromeFooter, SidebarChromeHeader } from "../components/sidebar/SidebarChrome";
import { SidebarContent, useSidebarMobile } from "../components/ui/sidebar";
import { BotAvatarCanvas } from "./BotAvatarCanvas";
import { ServiceLoginTiles } from "./ServiceLoginTiles";
import { useBotStore } from "./botStore";
import { buabotApi } from "./types";

export function BotSidebar() {
  const gt = useGT();
  const navigate = useNavigate();
  const pathname = useLocation({ select: (loc) => loc.pathname });
  const { isMobile, setOpenMobile } = useSidebarMobile();

  const bots = useBotStore((s) => s.bots);
  const selectedBotId = useBotStore((s) => s.selectedBotId);
  const mainPanelMode = useBotStore((s) => s.mainPanelMode);
  const initialized = useBotStore((s) => s.initialized);
  const refreshBots = useBotStore((s) => s.refreshBots);
  const selectBot = useBotStore((s) => s.selectBot);
  const openSpacesOverview = useBotStore((s) => s.openSpacesOverview);
  const openLeadsView = useBotStore((s) => s.openLeadsView);
  const openEmailsView = useBotStore((s) => s.openEmailsView);
  const openCreator = useBotStore((s) => s.openCreator);
  const quickCreateBot = useBotStore((s) => s.quickCreateBot);
  const quickCreating = useBotStore((s) => s.quickCreating);
  const deleteBot = useBotStore((s) => s.deleteBot);

  const [query, setQuery] = useState("");
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [importingCsv, setImportingCsv] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads bots and refreshes live space status on a background interval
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

  const handleCsvChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setImportingCsv(true);
    setImportNotice(null);
    try {
      const text = await file.text();
      const res = await buabotApi.importPasswordsCsv(text);
      const syncedLabel =
        res.syncedProfiles && res.syncedProfiles > 0
          ? gt`Imported ${res.imported} passwords (${res.syncedProfiles} Chrome profiles synced)`
          : gt`Imported ${res.imported} passwords (${res.total} saved)`;
      setImportNotice(syncedLabel);
      window.setTimeout(() => setImportNotice(null), 4500);
    } catch (err) {
      setImportNotice(err instanceof Error ? err.message : gt`Could not import CSV`);
    } finally {
      setImportingCsv(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <SidebarChromeHeader isElectron={isElectron} />

      <div className="flex flex-col gap-0.5 px-2.5 pb-2">
        <button
          type="button"
          data-active={mainPanelMode === "spaces" ? "true" : "false"}
          onClick={() => {
            openSpacesOverview();
            if (isMobile) setOpenMobile(false);
            if (pathname !== "/") void navigate({ to: "/" });
          }}
          className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-sidebar-foreground/85 transition-colors hover:bg-white/8 hover:text-sidebar-foreground data-[active=true]:bg-white/12 data-[active=true]:font-semibold data-[active=true]:text-sidebar-foreground"
        >
          <span className="flex items-center gap-2">
            <LayoutGridIcon className="size-3.5" />
            <T>Spaces</T>
          </span>
          <span className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-3xs text-sidebar-muted-foreground">
            {bots.length}
          </span>
        </button>

        <button
          type="button"
          data-active={mainPanelMode === "leads" ? "true" : "false"}
          onClick={() => {
            openLeadsView();
            if (isMobile) setOpenMobile(false);
            if (pathname !== "/") void navigate({ to: "/" });
          }}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-sidebar-foreground/85 transition-colors hover:bg-white/8 hover:text-sidebar-foreground data-[active=true]:bg-white/12 data-[active=true]:font-semibold data-[active=true]:text-sidebar-foreground"
        >
          <UsersIcon className="size-3.5 shrink-0" />
          <T>Lead Finder</T>
        </button>

        <button
          type="button"
          data-active={mainPanelMode === "emails" ? "true" : "false"}
          onClick={() => {
            openEmailsView();
            if (isMobile) setOpenMobile(false);
            if (pathname !== "/") void navigate({ to: "/" });
          }}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-sidebar-foreground/85 transition-colors hover:bg-white/8 hover:text-sidebar-foreground data-[active=true]:bg-white/12 data-[active=true]:font-semibold data-[active=true]:text-sidebar-foreground"
        >
          <MailIcon className="size-3.5 shrink-0" />
          <T>Emails</T>
        </button>
      </div>

      <ServiceLoginTiles />

      <div className="flex items-center gap-1.5 px-2.5 pb-2">
        <div className="min-w-0 flex-1">
          <SearchField
            size="sm"
            value={query}
            onValueChange={setQuery}
            placeholder={gt`Search`}
            className="w-full"
          />
        </div>

        <GlassButton
          type="button"
          size="sm"
          disabled={quickCreating}
          aria-label={gt`New Space`}
          icon={<PlusIcon className="size-3.5" />}
          onClick={() => {
            void quickCreateBot().then(() => {
              if (isMobile) setOpenMobile(false);
              if (pathname !== "/") void navigate({ to: "/" });
            });
          }}
        />
      </div>

      <SidebarContent className="min-h-0 flex-1 overflow-y-auto">
        <div className="px-2.5 py-1">
          {filteredBots.length === 0 ? (
            <div className="rounded-xl px-3 py-5 text-center text-xs text-sidebar-muted-foreground">
              {bots.length === 0 ? (
                <T>No spaces yet. Click + to create one.</T>
              ) : (
                <T>No spaces match your search.</T>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              {filteredBots.map((bot) => {
                const active =
                  pathname === "/" && mainPanelMode === "bot" && selectedBotId === bot.id;
                const isRunning = bot.liveDesktop !== null;
                const rowContent = (
                  <div
                    data-active={active ? "true" : "false"}
                    className={cn(
                      "group relative flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 transition-all",
                      active ? "" : "border border-transparent bg-transparent hover:bg-white/6",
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
                return active ? (
                  <Glass key={bot.id} variant="regular" style={{ borderRadius: 12 }}>
                    {rowContent}
                  </Glass>
                ) : (
                  <div key={bot.id}>{rowContent}</div>
                );
              })}
            </div>
          )}
        </div>
      </SidebarContent>

      <div className="px-2.5 pt-2 pb-1">
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          onChange={(event) => void handleCsvChange(event)}
          className="hidden"
        />
        <GlassButton
          type="button"
          size="sm"
          loading={importingCsv}
          icon={<KeyRoundIcon className="size-3.5" />}
          onClick={() => fileInputRef.current?.click()}
          className="w-full justify-center"
        >
          {importingCsv ? gt`Importing...` : gt`Import Passwords CSV`}
        </GlassButton>
        {importNotice ? (
          <p className="mt-1 truncate px-1 text-center text-3xs text-sidebar-muted-foreground">
            {importNotice}
          </p>
        ) : null}
      </div>

      <SidebarChromeFooter isElectron={isElectron} />
    </div>
  );
}
