import { useEffect, useState } from "react";
import { T, useGT } from "gt-react";
import {
  ArrowDownLeftIcon,
  ArrowLeftIcon,
  ArrowUpRightIcon,
  InboxIcon,
  Loader2Icon,
  MailIcon,
  RefreshCwIcon,
  SearchIcon,
  Settings2Icon,
} from "lucide-react";

import { isElectron } from "../env";
import { cn, isMacPlatform } from "../lib/utils";
import { SidebarInset, SidebarTrigger } from "../components/ui/sidebar";
import { BotAvatarCanvas } from "./BotAvatarCanvas";
import { useBotStore } from "./botStore";
import { buabotApi, type BotEmailMessageRecord } from "./types";

function formatMailTimestamp(iso: string): string {
  if (!iso) return "";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function EmailsView() {
  const gt = useGT();
  const bots = useBotStore((s) => s.bots);
  const returnToBotWorkspace = useBotStore((s) => s.returnToBotWorkspace);
  const openGmailView = useBotStore((s) => s.openGmailView);

  const [messages, setMessages] = useState<ReadonlyArray<BotEmailMessageRecord>>([]);
  const [accountsCount, setAccountsCount] = useState(0);
  const [selectedBotTab, setSelectedBotTab] = useState<string>("all");
  const [directionFilter, setDirectionFilter] = useState<"all" | "outbound" | "inbound">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fetches stored outbound emails and synced replies on mount
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await buabotApi.listEmails({ limit: 300 });
        if (!active) return;
        setMessages(res.messages);
        setAccountsCount(res.accounts.length);
        setSelectedMessageId((prev) =>
          prev && res.messages.some((m) => m.id === prev) ? prev : (res.messages[0]?.id ?? null),
        );
        setError(null);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const handleSyncReplies = async () => {
    setSyncing(true);
    setError(null);
    setSyncNotice(null);
    try {
      const syncRes = await buabotApi.syncEmails();
      const fresh = await buabotApi.listEmails({ limit: 300 });
      setMessages(fresh.messages);
      setAccountsCount(fresh.accounts.length);
      if (syncRes.errors.length > 0) {
        setError(syncRes.errors.join(" | "));
      } else {
        setSyncNotice(
          syncRes.syncedCount > 0
            ? gt`Synced ${syncRes.syncedCount} new replies from Gmail`
            : gt`Inbox is up to date`,
        );
        window.setTimeout(() => setSyncNotice(null), 3200);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncing(false);
    }
  };

  const countForBot = (botId: string): number => {
    if (botId === "all") return messages.length;
    if (botId === "unassigned") return messages.filter((m) => !m.botId).length;
    return messages.filter((m) => m.botId === botId).length;
  };

  const unassignedCount = countForBot("unassigned");
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredMessages = messages.filter((msg) => {
    if (selectedBotTab !== "all") {
      if (selectedBotTab === "unassigned" && msg.botId) return false;
      if (selectedBotTab !== "unassigned" && msg.botId !== selectedBotTab) return false;
    }
    if (directionFilter !== "all" && msg.direction !== directionFilter) return false;
    if (!normalizedQuery) return true;
    return [msg.subject, msg.fromEmail, msg.toEmail, msg.body, msg.botName]
      .join(" ")
      .toLowerCase()
      .includes(normalizedQuery);
  });

  const activeMessage =
    filteredMessages.find((m) => m.id === selectedMessageId) ?? filteredMessages[0] ?? null;

  const reserveWindowsControlsInset =
    isElectron && typeof navigator !== "undefined" && !isMacPlatform(navigator.platform);

  return (
    <SidebarInset role="main" className="flex h-dvh min-h-0 flex-col overflow-hidden">
      {/* Header */}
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
          <MailIcon className="size-4 text-primary" />
          <h1 className="truncate text-sm font-semibold text-foreground">
            <T>Emails</T>
          </h1>
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-3xs text-muted-foreground">
            {gt`${accountsCount} Gmail`}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2 [-webkit-app-region:no-drag]">
          <button
            type="button"
            onClick={openGmailView}
            className="buabot-glass-pill flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-2xs font-medium text-foreground"
          >
            <Settings2Icon className="size-3" />
            <T>Gmail Accounts</T>
          </button>
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncReplies()}
            className="buabot-glass-pill flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-2xs font-semibold text-foreground disabled:opacity-50"
          >
            {syncing ? (
              <Loader2Icon className="size-3 animate-spin" />
            ) : (
              <RefreshCwIcon className="size-3" />
            )}
            <T>Sync Replies</T>
          </button>
        </div>
      </header>

      {/* Top-Bar Per-Bot Tabs */}
      <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border bg-muted/25 px-3 py-1.5">
        <button
          type="button"
          onClick={() => setSelectedBotTab("all")}
          className={cn(
            "flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-2xs font-medium transition-colors",
            selectedBotTab === "all"
              ? "bg-background font-semibold text-foreground shadow-xs ring-1 ring-border"
              : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
          )}
        >
          <InboxIcon className="size-3.5" />
          <T>All Mail</T>
          <span className="rounded bg-muted px-1 py-0.5 font-mono text-3xs text-muted-foreground">
            {messages.length}
          </span>
        </button>

        {bots.map((bot) => {
          const isActive = selectedBotTab === bot.id;
          const count = countForBot(bot.id);
          return (
            <button
              key={bot.id}
              type="button"
              onClick={() => setSelectedBotTab(bot.id)}
              className={cn(
                "flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-2xs font-medium transition-colors",
                isActive
                  ? "bg-background font-semibold text-foreground shadow-xs ring-1 ring-border"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
              )}
            >
              <BotAvatarCanvas avatar={bot.avatar} state={bot.status} size={18} still />
              <span className="max-w-28 truncate">{bot.name}</span>
              <span className="rounded bg-muted px-1 py-0.5 font-mono text-3xs text-muted-foreground">
                {count}
              </span>
            </button>
          );
        })}

        {unassignedCount > 0 ? (
          <button
            type="button"
            onClick={() => setSelectedBotTab("unassigned")}
            className={cn(
              "flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-2xs font-medium transition-colors",
              selectedBotTab === "unassigned"
                ? "bg-background font-semibold text-foreground shadow-xs ring-1 ring-border"
                : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
            )}
          >
            <T>General</T>
            <span className="rounded bg-muted px-1 py-0.5 font-mono text-3xs text-muted-foreground">
              {unassignedCount}
            </span>
          </button>
        ) : null}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
        <div className="flex items-center gap-1 text-2xs">
          {(
            [
              ["all", gt`All`],
              ["outbound", gt`Sent`],
              ["inbound", gt`Replies`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setDirectionFilter(key)}
              className={cn(
                "cursor-pointer rounded-full px-2.5 py-1 font-medium transition-colors",
                directionFilter === key
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex min-w-44 max-w-xs flex-1 items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1">
          <SearchIcon className="size-3.5 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={gt`Search subject, recipient, body...`}
            className="w-full bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />
        </div>
      </div>

      {syncNotice ? (
        <div className="shrink-0 border-b border-border bg-success/10 px-4 py-1 text-2xs text-success">
          {syncNotice}
        </div>
      ) : null}
      {error ? (
        <div className="shrink-0 border-b border-border bg-destructive/10 px-4 py-1 text-2xs text-destructive">
          {error}
        </div>
      ) : null}

      {/* Split Mail List + Reader */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {loading ? (
          <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
            <T>Loading emails...</T>
          </div>
        ) : filteredMessages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
            <InboxIcon className="size-8 text-muted-foreground/60" />
            <p className="text-xs font-medium text-foreground">
              <T>No emails in this view yet</T>
            </p>
            <p className="max-w-sm text-2xs text-muted-foreground">
              <T>
                Outbound emails sent by your bots appear here automatically. Click Sync Replies to
                pull responses from your connected Gmail accounts.
              </T>
            </p>
          </div>
        ) : (
          <>
            <div className="w-80 shrink-0 overflow-y-auto border-r border-border md:w-96">
              {filteredMessages.map((msg) => {
                const isSelected = msg.id === activeMessage?.id;
                const isReply = msg.direction === "inbound";
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => setSelectedMessageId(msg.id)}
                    className={cn(
                      "flex w-full cursor-pointer flex-col gap-1 border-b border-border/60 px-3.5 py-2.5 text-left transition-colors",
                      isSelected ? "bg-muted/70" : "hover:bg-muted/35",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5 text-2xs font-semibold text-foreground">
                        {isReply ? (
                          <ArrowDownLeftIcon className="size-3 shrink-0 text-success" />
                        ) : (
                          <ArrowUpRightIcon className="size-3 shrink-0 text-info" />
                        )}
                        <span className="truncate">{isReply ? msg.fromEmail : msg.toEmail}</span>
                      </span>
                      <span className="shrink-0 font-mono text-3xs text-muted-foreground">
                        {formatMailTimestamp(msg.sentAt)}
                      </span>
                    </div>
                    <div className="truncate text-xs font-medium text-foreground">
                      {msg.subject}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-2xs text-muted-foreground">
                        {msg.bodyPreview}
                      </span>
                      {msg.botName ? (
                        <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-3xs font-medium text-muted-foreground">
                          {msg.botName}
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="scrollbar-gutter-both min-w-0 flex-1 overflow-y-auto p-5">
              {activeMessage ? (
                <div className="mx-auto max-w-2xl space-y-4">
                  <div className="space-y-2 border-b border-border pb-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-3xs font-semibold",
                          activeMessage.direction === "inbound"
                            ? "bg-success/15 text-success"
                            : "bg-info/15 text-info",
                        )}
                      >
                        {activeMessage.direction === "inbound" ? gt`Reply` : gt`Sent`}
                      </span>
                      {activeMessage.botName ? (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-3xs font-medium text-foreground">
                          {activeMessage.botName}
                        </span>
                      ) : null}
                      {activeMessage.status === "dry_run" ? (
                        <span className="rounded-full bg-warning/15 px-2 py-0.5 text-3xs font-medium text-warning">
                          <T>Dry Run</T>
                        </span>
                      ) : null}
                      <span className="ml-auto font-mono text-3xs text-muted-foreground">
                        {formatMailTimestamp(activeMessage.sentAt)}
                      </span>
                    </div>

                    <h2 className="text-base font-semibold text-foreground">
                      {activeMessage.subject}
                    </h2>

                    <div className="space-y-0.5 text-2xs text-muted-foreground">
                      <div>
                        <span className="font-semibold text-foreground">{gt`From:`}</span>{" "}
                        {activeMessage.fromEmail}
                      </div>
                      <div>
                        <span className="font-semibold text-foreground">{gt`To:`}</span>{" "}
                        {activeMessage.toEmail}
                      </div>
                    </div>
                  </div>

                  <div className="whitespace-pre-wrap text-xs leading-relaxed text-foreground">
                    {activeMessage.body || activeMessage.bodyPreview}
                  </div>
                </div>
              ) : null}
            </div>
          </>
        )}
      </div>
    </SidebarInset>
  );
}
