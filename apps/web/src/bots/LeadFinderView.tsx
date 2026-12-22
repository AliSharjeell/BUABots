import { useEffect, useState } from "react";
import { Button as GlassButton, Glass, SearchField } from "glisse";
import { T, useGT } from "gt-react";
import {
  ArrowLeftIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  Loader2Icon,
  MailCheckIcon,
  PhoneIcon,
  PlusIcon,
  RefreshCwIcon,
  Share2Icon,
  SquareIcon,
  TargetIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";

import { useComposerDraftStore } from "../composerDraftStore";
import { isElectron } from "../env";
import { cn, isMacPlatform } from "../lib/utils";
import { SidebarInset, SidebarTrigger } from "../components/ui/sidebar";
import { BotAvatarCanvas } from "./BotAvatarCanvas";
import { useBotStore } from "./botStore";
import { LeadFinderChatPane, type LeadFinderThreadRef } from "./LeadFinderChatPane";
import { buabotApi, type LeadItemRecord, type LeadTabRecord } from "./types";

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadLeadsCsv(tab: LeadTabRecord): void {
  const headers = [
    "Full Name",
    "Company",
    "Domain",
    "Title",
    "Email",
    "Email Verdict",
    "Phone",
    "Profile URL",
    "About / Why Chosen",
    "ICP Score",
    "Industry",
    "Region",
    "Website",
  ];
  const rows = [
    headers.join(","),
    ...tab.leads.map((lead) =>
      [
        lead.fullName,
        lead.company,
        lead.domain,
        lead.title,
        lead.email,
        lead.verdict,
        lead.phone,
        lead.profileUrl,
        lead.about,
        lead.icpScore,
        lead.industry,
        lead.region,
        lead.website,
      ]
        .map(escapeCsvCell)
        .join(","),
    ),
  ];
  const blob = new Blob([rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const slug =
    tab.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "leads";
  link.href = url;
  link.download = `${slug}-${tab.leads.length}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function verdictBadgeClass(verdict: string): string {
  if (verdict === "SEND") return "bg-success/15 text-success border-success/30";
  if (verdict === "PLAUSIBLE" || verdict === "CATCHALL") {
    return "bg-warning/15 text-warning border-warning/30";
  }
  if (verdict === "RISKY") return "bg-destructive/15 text-destructive border-destructive/30";
  return "bg-muted text-muted-foreground border-border";
}

function formatProfileLabel(profileUrl: string, fallback: string): string {
  try {
    const host = new URL(profileUrl).hostname.replace(/^www\./, "").toLowerCase();
    if (host.includes("linkedin")) return "LinkedIn";
    if (host.includes("x.com") || host.includes("twitter")) return "X";
    if (host.includes("github")) return "GitHub";
    return host;
  } catch {
    return fallback;
  }
}

export function LeadFinderView() {
  const gt = useGT();
  const bots = useBotStore((s) => s.bots);
  const returnToBotWorkspace = useBotStore((s) => s.returnToBotWorkspace);
  const handoffPromptToBot = useBotStore((s) => s.handoffPromptToBot);

  const [workspacePath, setWorkspacePath] = useState<string | null>(null);
  const [tabs, setTabs] = useState<ReadonlyArray<LeadTabRecord>>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [agentWorking, setAgentWorking] = useState(false);
  const [chatThreadRef, setChatThreadRef] = useState<LeadFinderThreadRef | null>(null);
  const [tableFilter, setTableFilter] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "verified" | "phone">("all");
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [sharingBotId, setSharingBotId] = useState<string | null>(null);
  const [renamingTabId, setRenamingTabId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasRunningJob = tabs.some((tab) => tab.job.status === "running");
  const shouldPoll = hasRunningJob || agentWorking;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads persisted lead tabs and shared Lead Finder workspace path on mount
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [tabsData, wsData] = await Promise.all([
          buabotApi.listLeadTabs(),
          buabotApi.getLeadWorkspace(),
        ]);
        if (!active) return;
        setWorkspacePath(wsData.workspace.workspacePath);
        setTabs(tabsData.tabs);
        setActiveTabId((prev) =>
          prev && tabsData.tabs.some((t) => t.id === prev) ? prev : (tabsData.tabs[0]?.id ?? null),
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

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- refreshes leads table live while the active tab's T3 agent or discovery job is running
  useEffect(() => {
    if (!shouldPoll) return;
    let active = true;
    let pending = false;
    const poll = () => {
      if (!active || document.hidden || pending) return;
      pending = true;
      void buabotApi
        .listLeadTabs()
        .then((data) => {
          if (!active) return;
          setTabs(data.tabs);
        })
        .catch(() => {})
        .finally(() => {
          pending = false;
        });
    };
    poll();
    const timer = window.setInterval(poll, 2200);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [shouldPoll]);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0] ?? null;
  const reserveWindowsControlsInset =
    isElectron && typeof navigator !== "undefined" && !isMacPlatform(navigator.platform);

  const replaceTabInState = (updated: LeadTabRecord) => {
    setTabs((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  const handleRefreshTabs = async () => {
    try {
      const data = await buabotApi.listLeadTabs();
      setTabs(data.tabs);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreateTab = async () => {
    try {
      const res = await buabotApi.createLeadTab();
      setTabs(res.tabs);
      setActiveTabId(res.tab.id);
      setShareMenuOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteTab = async (tabId: string) => {
    try {
      const res = await buabotApi.deleteLeadTab(tabId);
      setTabs(res.tabs);
      if (activeTabId === tabId) {
        setActiveTabId(res.tabs[0]?.id ?? null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCommitRename = async (tabId: string) => {
    const clean = renameDraft.trim();
    setRenamingTabId(null);
    if (!clean) return;
    try {
      const res = await buabotApi.renameLeadTab(tabId, clean);
      replaceTabInState(res.tab);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleStopJob = async () => {
    if (!activeTab) return;
    try {
      const res = await buabotApi.stopLeadTab(activeTab.id);
      replaceTabInState(res.tab);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteLead = async (leadId: string) => {
    if (!activeTab) return;
    try {
      const res = await buabotApi.deleteLeadItem(activeTab.id, leadId);
      replaceTabInState(res.tab);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleShareToBot = async (botId: string) => {
    if (!activeTab) return;
    setSharingBotId(botId);
    setError(null);
    try {
      const res = await buabotApi.shareLeadTabToBot(activeTab.id, botId);
      setShareMenuOpen(false);
      handoffPromptToBot(botId, res.prompt);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSharingBotId(null);
    }
  };

  const handleCopy = (key: string, value: string) => {
    if (!value) return;
    void navigator.clipboard.writeText(value).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1600);
    });
  };

  const handleUseSuggestion = (suggestion: string) => {
    if (!chatThreadRef) return;
    const withTab = activeTab
      ? `${suggestion}. Include verified emails, phone numbers, profile links, and a brief note on why each lead was chosen, streaming into tab ${activeTab.id} ("${activeTab.title}").`
      : suggestion;
    useComposerDraftStore.getState().setPrompt(chatThreadRef, withTab);
  };

  const normalizedFilter = tableFilter.trim().toLowerCase();
  const visibleLeads: ReadonlyArray<LeadItemRecord> = (activeTab?.leads ?? []).filter((lead) => {
    if (
      filterMode === "verified" &&
      lead.verdict !== "SEND" &&
      lead.verdict !== "PLAUSIBLE" &&
      lead.verdict !== "CATCHALL"
    ) {
      return false;
    }
    if (filterMode === "phone" && !lead.phone.trim()) {
      return false;
    }
    if (!normalizedFilter) return true;
    return [
      lead.fullName,
      lead.company,
      lead.domain,
      lead.title,
      lead.email,
      lead.phone,
      lead.about,
      lead.profileUrl,
      lead.region,
    ]
      .join(" ")
      .toLowerCase()
      .includes(normalizedFilter);
  });

  const progressPct =
    activeTab && activeTab.job.targetCount > 0
      ? Math.min(100, Math.round((activeTab.leads.length / activeTab.job.targetCount) * 100))
      : 0;

  return (
    <SidebarInset role="main" className="flex h-dvh min-h-0 flex-col overflow-hidden">
      {/* Top Header */}
      <header
        className={cn(
          "relative z-20 flex h-[var(--workspace-topbar-height)] shrink-0 items-center justify-between gap-3 border-b border-border px-4",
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
          <GlassButton
            type="button"
            size="sm"
            icon={<ArrowLeftIcon className="size-3" />}
            onClick={returnToBotWorkspace}
          >
            <T>Back</T>
          </GlassButton>
          <h1 className="truncate text-sm font-semibold text-foreground">
            <T>Lead Finder</T>
          </h1>
          <span className="hidden rounded bg-muted px-1.5 py-0.5 font-mono text-3xs text-muted-foreground sm:inline">
            {gt`OpenGTM + Verdict`}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2 [-webkit-app-region:no-drag]">
          <GlassButton
            type="button"
            size="sm"
            aria-label={gt`Refresh leads`}
            icon={<RefreshCwIcon className="size-3" />}
            onClick={() => void handleRefreshTabs()}
          />

          {activeTab && activeTab.leads.length > 0 ? (
            <GlassButton
              type="button"
              size="sm"
              icon={<DownloadIcon className="size-3" />}
              onClick={() => {
                downloadLeadsCsv(activeTab);
                setNotice(gt`Exported ${activeTab.leads.length} leads to CSV`);
                window.setTimeout(() => setNotice(null), 2600);
              }}
            >
              <T>Export CSV</T>
            </GlassButton>
          ) : null}

          <div className="relative">
            <GlassButton
              type="button"
              size="sm"
              variant="filled"
              disabled={!activeTab || activeTab.leads.length === 0 || bots.length === 0}
              icon={<Share2Icon className="size-3" />}
              onClick={() => setShareMenuOpen((open) => !open)}
            >
              <T>Share to Bot</T>
            </GlassButton>
            {shareMenuOpen ? (
              <div className="absolute top-full right-0 z-50 mt-1.5 w-60">
                <Glass
                  variant="regular"
                  style={{ borderRadius: 14 }}
                  className="overflow-hidden p-1.5 shadow-xl"
                >
                  <div className="px-2 py-1 text-3xs font-medium text-muted-foreground">
                    <T>Send leads CSV to a bot chat</T>
                  </div>
                  <div className="max-h-64 overflow-y-auto">
                    {bots.map((bot) => (
                      <button
                        key={bot.id}
                        type="button"
                        disabled={sharingBotId !== null}
                        onClick={() => void handleShareToBot(bot.id)}
                        className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-white/10 disabled:opacity-50"
                      >
                        <BotAvatarCanvas avatar={bot.avatar} state={bot.status} size={22} still />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-foreground">{bot.name}</div>
                          {bot.role ? (
                            <div className="truncate text-3xs text-muted-foreground">
                              {bot.role}
                            </div>
                          ) : null}
                        </div>
                        {sharingBotId === bot.id ? (
                          <Loader2Icon className="size-3 animate-spin text-muted-foreground" />
                        ) : null}
                      </button>
                    ))}
                  </div>
                </Glass>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/* Split Workspace: Per-Tab T3 Chat (left) + Lead Tabs & Live Table (right) */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left: Independent T3 ChatView for the currently selected tab */}
        <div className="flex min-h-0 w-[390px] shrink-0 flex-col border-r border-border xl:w-[440px]">
          {activeTab ? (
            <LeadFinderChatPane
              key={activeTab.id}
              tab={activeTab}
              workspacePath={workspacePath}
              onTabUpdated={replaceTabInState}
              onWorkingChange={setAgentWorking}
              onThreadReady={setChatThreadRef}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
              <T>Loading chat...</T>
            </div>
          )}
        </div>

        {/* Right: Top Organization Tabs + Live Progress + Structured Leads Table */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-muted/25 px-3 py-1.5">
            {tabs.map((tab) => {
              const isActive = tab.id === activeTab?.id;
              const isRunning = tab.job.status === "running";
              return (
                <div
                  key={tab.id}
                  className={cn(
                    "group flex max-w-52 shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-2xs transition-colors",
                    isActive
                      ? "bg-background font-semibold text-foreground shadow-xs ring-1 ring-border"
                      : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                  )}
                >
                  {isRunning ? (
                    <Loader2Icon className="size-3 shrink-0 animate-spin text-primary" />
                  ) : null}
                  {renamingTabId === tab.id ? (
                    <input
                      type="text"
                      autoFocus
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onBlur={() => void handleCommitRename(tab.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void handleCommitRename(tab.id);
                        if (e.key === "Escape") setRenamingTabId(null);
                      }}
                      className="w-28 bg-transparent text-2xs outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTabId(tab.id);
                        setShareMenuOpen(false);
                      }}
                      onDoubleClick={() => {
                        setRenamingTabId(tab.id);
                        setRenameDraft(tab.title);
                      }}
                      className="truncate text-left"
                    >
                      {tab.title}
                    </button>
                  )}
                  <span className="rounded bg-muted px-1 py-0.5 font-mono text-3xs text-muted-foreground">
                    {tab.leads.length}
                  </span>
                  {tabs.length > 1 ? (
                    <button
                      type="button"
                      aria-label={gt`Close lead tab`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteTab(tab.id);
                      }}
                      className="flex size-4 shrink-0 cursor-pointer items-center justify-center rounded opacity-60 hover:bg-muted hover:opacity-100"
                    >
                      <XIcon className="size-2.5" />
                    </button>
                  ) : null}
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => void handleCreateTab()}
              aria-label={gt`New lead tab`}
              className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <PlusIcon className="size-3.5" />
            </button>
          </div>

          {activeTab &&
          (activeTab.job.status === "running" ||
            activeTab.job.status === "error" ||
            activeTab.leads.length > 0) ? (
            <div className="shrink-0 border-b border-border bg-card/60 px-4 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-2xs">
                <div className="flex min-w-0 items-center gap-2">
                  {activeTab.job.status === "running" || agentWorking ? (
                    <Loader2Icon className="size-3.5 shrink-0 animate-spin text-primary" />
                  ) : (
                    <TargetIcon className="size-3.5 shrink-0 text-primary" />
                  )}
                  <span className="truncate font-medium text-foreground">
                    {activeTab.job.phase || gt`Ready`}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-3 font-mono text-3xs text-muted-foreground">
                  <span>
                    {activeTab.job.targetCount > 0
                      ? `${activeTab.leads.length} / ${activeTab.job.targetCount}`
                      : `${activeTab.leads.length}`}
                  </span>
                  <span className="flex items-center gap-1 text-success">
                    <MailCheckIcon className="size-3" />
                    {activeTab.job.verifiedCount}
                  </span>
                  <span className="flex items-center gap-1 text-foreground">
                    <PhoneIcon className="size-3" />
                    {activeTab.job.phoneCount}
                  </span>
                  {activeTab.job.status === "running" ? (
                    <GlassButton
                      type="button"
                      size="sm"
                      destructive
                      icon={<SquareIcon className="size-2.5" />}
                      onClick={() => void handleStopJob()}
                    >
                      <T>Stop</T>
                    </GlassButton>
                  ) : null}
                </div>
              </div>
              {activeTab.job.status === "running" || progressPct > 0 ? (
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-300"
                    style={{
                      width: `${Math.max(activeTab.job.status === "running" ? 4 : 0, progressPct)}%`,
                    }}
                  />
                </div>
              ) : null}
            </div>
          ) : null}

          {notice ? (
            <div className="shrink-0 border-b border-border bg-success/10 px-4 py-1 text-2xs text-success">
              {notice}
            </div>
          ) : null}
          {error ? (
            <div className="flex shrink-0 items-center justify-between border-b border-border bg-destructive/10 px-4 py-1 text-2xs text-destructive">
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)}>
                <XIcon className="size-3" />
              </button>
            </div>
          ) : null}

          {activeTab && activeTab.leads.length > 0 ? (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
              <div className="min-w-44 flex-1">
                <SearchField
                  size="sm"
                  value={tableFilter}
                  onValueChange={setTableFilter}
                  placeholder={gt`Filter by name, company, email, phone, or notes...`}
                  className="w-full"
                />
              </div>
              <div className="flex items-center gap-1 text-2xs">
                {(
                  [
                    ["all", gt`All (${activeTab.leads.length})`],
                    ["verified", gt`Verified (${activeTab.job.verifiedCount})`],
                    ["phone", gt`Phones (${activeTab.job.phoneCount})`],
                  ] as const
                ).map(([key, label]) => (
                  <GlassButton
                    key={key}
                    type="button"
                    size="sm"
                    variant={filterMode === key ? "filled" : "glass"}
                    onClick={() => setFilterMode(key)}
                  >
                    {label}
                  </GlassButton>
                ))}
              </div>
            </div>
          ) : null}

          <div className="min-h-0 flex-1 overflow-auto">
            {loading ? (
              <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                <T>Loading lead lists...</T>
              </div>
            ) : !activeTab || activeTab.leads.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
                <div className="max-w-md space-y-1.5">
                  <h2 className="text-sm font-semibold text-foreground">
                    <T>Ask this tab&apos;s chat to discover leads</T>
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    <T>
                      Each tab has its own independent chat. Leads with verified emails, phone
                      numbers, profile links, and fit notes stream directly into this table.
                    </T>
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {[
                    gt`Find 50 investors in SF`,
                    gt`Find 25 freight brokers in Texas`,
                    gt`Find 20 B2B SaaS founders in NYC`,
                  ].map((suggestion) => (
                    <GlassButton
                      key={suggestion}
                      type="button"
                      size="sm"
                      onClick={() => handleUseSuggestion(suggestion)}
                    >
                      {suggestion}
                    </GlassButton>
                  ))}
                </div>
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-border bg-muted/85 text-3xs font-semibold uppercase tracking-wide text-muted-foreground backdrop-blur">
                  <tr>
                    <th className="w-9 px-3 py-2">#</th>
                    <th className="px-3 py-2">
                      <T>Contact &amp; Profile</T>
                    </th>
                    <th className="px-3 py-2">
                      <T>Company</T>
                    </th>
                    <th className="px-3 py-2">
                      <T>About / Why Chosen</T>
                    </th>
                    <th className="px-3 py-2">
                      <T>Email</T>
                    </th>
                    <th className="px-3 py-2">
                      <T>Phone</T>
                    </th>
                    <th className="w-14 px-3 py-2">
                      <T>ICP</T>
                    </th>
                    <th className="w-9 px-2 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {visibleLeads.map((lead, idx) => (
                    <tr key={lead.id} className="align-top transition-colors hover:bg-muted/35">
                      <td className="px-3 py-2.5 font-mono text-3xs text-muted-foreground">
                        {idx + 1}
                      </td>
                      <td className="max-w-44 px-3 py-2.5">
                        <div className="truncate font-medium text-foreground">
                          {lead.fullName || gt`Decision Maker`}
                        </div>
                        {lead.title ? (
                          <div className="truncate text-3xs text-muted-foreground">
                            {lead.title}
                          </div>
                        ) : null}
                        {lead.profileUrl ? (
                          <a
                            href={
                              /^https?:\/\//i.test(lead.profileUrl)
                                ? lead.profileUrl
                                : `https://${lead.profileUrl}`
                            }
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 text-3xs font-medium text-primary hover:bg-primary/20"
                          >
                            <span>{formatProfileLabel(lead.profileUrl, gt`Profile`)}</span>
                            <ExternalLinkIcon className="size-2.5" />
                          </a>
                        ) : null}
                      </td>
                      <td className="max-w-40 px-3 py-2.5">
                        <div className="truncate font-medium text-foreground">{lead.company}</div>
                        {lead.domain ? (
                          <a
                            href={lead.website || `https://${lead.domain}`}
                            target="_blank"
                            rel="noreferrer"
                            className="truncate text-3xs text-primary hover:underline"
                          >
                            {lead.domain}
                          </a>
                        ) : null}
                      </td>
                      <td className="max-w-64 px-3 py-2.5">
                        {lead.about ? (
                          <p className="line-clamp-3 text-2xs leading-snug text-muted-foreground">
                            {lead.about}
                          </p>
                        ) : (
                          <span className="text-3xs text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="max-w-56 px-3 py-2.5">
                        {lead.email ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-mono text-2xs text-foreground">
                              {lead.email}
                            </span>
                            <span
                              className={cn(
                                "shrink-0 rounded border px-1 py-0.5 font-mono text-3xs font-semibold",
                                verdictBadgeClass(lead.verdict),
                              )}
                            >
                              {lead.verdict}
                            </span>
                            <button
                              type="button"
                              aria-label={gt`Copy email`}
                              onClick={() => handleCopy(`em-${lead.id}`, lead.email)}
                              className="shrink-0 cursor-pointer text-muted-foreground hover:text-foreground"
                            >
                              {copiedKey === `em-${lead.id}` ? (
                                <CheckIcon className="size-3 text-success" />
                              ) : (
                                <CopyIcon className="size-3" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-3xs text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        {lead.phone ? (
                          <div className="flex items-center gap-1.5 font-mono text-2xs text-foreground">
                            <span>{lead.phone}</span>
                            <button
                              type="button"
                              aria-label={gt`Copy phone`}
                              onClick={() => handleCopy(`ph-${lead.id}`, lead.phone)}
                              className="cursor-pointer text-muted-foreground hover:text-foreground"
                            >
                              {copiedKey === `ph-${lead.id}` ? (
                                <CheckIcon className="size-3 text-success" />
                              ) : (
                                <CopyIcon className="size-3" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-3xs text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-2xs text-foreground">
                        {lead.icpScore}
                      </td>
                      <td className="px-2 py-2.5">
                        <button
                          type="button"
                          aria-label={gt`Remove lead`}
                          onClick={() => void handleDeleteLead(lead.id)}
                          className="flex size-6 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                        >
                          <Trash2Icon className="size-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </SidebarInset>
  );
}
