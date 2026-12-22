import { readDesktopPrimaryBearerToken } from "../environments/primary/desktopAuth";
import type { AvatarDefinition } from "open-bot-avatar";

export type BotAvatarMaterial = "flat" | "fluffy" | "glass";
export type BotAvatarMood = "neutral" | "happy";
export type BotAvatarState = "idle" | "thinking" | "working" | "waiting" | "blocked" | "done";

export interface BotAvatarConfig {
  readonly presetId: string;
  readonly customDefinition?: AvatarDefinition | null;
  readonly color: string;
  readonly eyeColor: string;
  readonly material: BotAvatarMaterial;
  readonly depth: number;
  readonly mood: BotAvatarMood;
}

export type BotDesktopOs =
  | "linux"
  | "macos-wsm"
  | "macos-native"
  | "windows-wacos"
  | "windows-native";

export interface BotMobileDeviceTarget {
  readonly id: string;
  readonly platform: "android" | "ios";
  readonly kind: "emulator" | "simulator" | "physical";
  readonly name: string;
  readonly serial?: string;
  readonly udid?: string;
  readonly avdName?: string;
  readonly harness?: string;
}

export interface DesktopPlatformInfo {
  readonly id: BotDesktopOs;
  readonly label: string;
  readonly description: string;
  readonly installed: boolean;
  readonly available: boolean;
  readonly running: boolean;
  readonly capabilities: ReadonlyArray<string>;
  readonly download_url?: string;
  readonly setup_hint?: string;
  readonly ssh_host?: string | null;
  readonly ssh_port?: number | null;
  readonly ssh_user?: string | null;
}

export interface MobileDeviceInfo {
  readonly id: string;
  readonly platform: "android" | "ios";
  readonly kind: "emulator" | "simulator" | "physical";
  readonly name: string;
  readonly state: string;
  readonly online: boolean;
  readonly serial?: string | null;
  readonly udid?: string | null;
  readonly avd_name?: string | null;
  readonly runtime?: string | null;
  readonly transport?: string | null;
  readonly harness?: string | null;
  readonly session?: string | null;
}

export interface BotDesktopConfig {
  readonly sessionName: string;
  readonly osPlatform?: BotDesktopOs;
  readonly sshHost?: string;
  readonly sshPort?: number;
  readonly sshUser?: string;
  readonly sshKey?: string;
  readonly deviceTarget?: BotMobileDeviceTarget | null;
  readonly defaultUrl: string;
  readonly width: number;
  readonly height: number;
  readonly lite: boolean;
  readonly autoStart: boolean;
  readonly browser: string;
}

export interface BotMessage {
  readonly id: string;
  readonly role: "user" | "bot" | "system";
  readonly content: string;
  readonly createdAt: string;
  readonly command?: string;
  readonly output?: string;
  readonly screenshotUrl?: string;
}

export interface LiveDesktopSession {
  readonly name: string;
  readonly os_platform?: BotDesktopOs;
  readonly capabilities?: ReadonlyArray<string>;
  readonly display?: string;
  readonly display_num?: number;
  readonly width?: number;
  readonly height?: number;
  readonly status?: string;
  readonly novnc_port?: number;
  readonly novnc_url?: string;
  readonly cdp_port?: number;
  readonly cdp_url?: string;
  readonly vnc_port?: number;
  readonly rss_mb?: number;
  readonly human_needed?: boolean;
  readonly human_reason?: string | null;
}

export interface AguiResources {
  readonly mem_total_mb?: number;
  readonly mem_available_mb?: number;
  readonly mem_used_mb?: number;
  readonly mem_used_pct?: number;
  readonly load_1m?: number;
  readonly cpu_count?: number;
  readonly profile?: string;
  readonly pressure?: string;
  readonly recommended_max_guis?: number;
  readonly advice?: string;
}

export interface BotRecord {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly instructions: string;
  readonly status: BotAvatarState;
  readonly avatar: BotAvatarConfig;
  readonly desktop: BotDesktopConfig;
  readonly workspacePath?: string;
  readonly linkedProjectId?: string | null;
  readonly linkedThreadId?: string | null;
  readonly linkedEnvironmentId?: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly messages: ReadonlyArray<BotMessage>;
  readonly liveDesktop: LiveDesktopSession | null;
}

export interface LeadItemRecord {
  readonly id: string;
  readonly fullName: string;
  readonly company: string;
  readonly domain: string;
  readonly title: string;
  readonly email: string;
  readonly verdict: string;
  readonly phone: string;
  readonly icpScore: number;
  readonly industry: string;
  readonly region: string;
  readonly website: string;
  readonly profileUrl: string;
  readonly about: string;
  readonly addedAt: string;
}

export interface LeadChatMessageRecord {
  readonly id: string;
  readonly role: "user" | "assistant";
  readonly content: string;
  readonly createdAt: string;
}

export interface LeadJobStateRecord {
  readonly status: "idle" | "running" | "completed" | "stopped" | "error";
  readonly targetCount: number;
  readonly foundCount: number;
  readonly verifiedCount: number;
  readonly phoneCount: number;
  readonly phase: string;
  readonly error: string | null;
  readonly startedAt: string | null;
  readonly updatedAt: string | null;
}

export interface LeadFinderWorkspaceRecord {
  readonly workspacePath: string;
  readonly linkedEnvironmentId: string | null;
  readonly linkedProjectId: string | null;
  readonly linkedThreadId: string | null;
}

export interface LeadTabRecord {
  readonly id: string;
  readonly title: string;
  readonly query: string;
  readonly linkedEnvironmentId?: string | null;
  readonly linkedProjectId?: string | null;
  readonly linkedThreadId?: string | null;
  readonly messages: ReadonlyArray<LeadChatMessageRecord>;
  readonly leads: ReadonlyArray<LeadItemRecord>;
  readonly job: LeadJobStateRecord;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface BotEmailMessageRecord {
  readonly id: string;
  readonly botId: string | null;
  readonly botName: string;
  readonly direction: "outbound" | "inbound";
  readonly fromEmail: string;
  readonly toEmail: string;
  readonly subject: string;
  readonly bodyPreview: string;
  readonly body: string;
  readonly messageId: string;
  readonly inReplyTo: string;
  readonly status: "sent" | "dry_run" | "received";
  readonly spamScore: number;
  readonly sentAt: string;
  readonly read: boolean;
}

export interface CreateBotPayload {
  readonly name: string;
  readonly role: string;
  readonly instructions: string;
  readonly avatar: BotAvatarConfig;
  readonly desktop: Partial<BotDesktopConfig>;
}

function resolveApiBase(): string {
  if (typeof window === "undefined") return "";
  const bootstraps = window.desktopBridge?.getLocalEnvironmentBootstraps?.();
  const primary = bootstraps?.find((entry) => entry.httpBaseUrl !== null) ?? bootstraps?.[0];
  if (primary?.httpBaseUrl) {
    return primary.httpBaseUrl.replace(/\/+$/, "");
  }
  if (primary?.wsBaseUrl) {
    try {
      const parsed = new URL(primary.wsBaseUrl);
      const protocol = parsed.protocol === "wss:" ? "https:" : "http:";
      return `${protocol}//${parsed.host}`;
    } catch {
      // Fallback to same-origin relative path.
    }
  }
  return "";
}

export function buabotApiUrl(path: string): string {
  return `${resolveApiBase()}/api/buabot${path}`;
}

export async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await readDesktopPrimaryBearerToken();
  const response = await fetch(buabotApiUrl(path), {
    redirect: "error",
    credentials: token ? "omit" : "include",
    ...init,
    headers: {
      ...(token ? { authorization: "Bearer " + token } : {}),
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...(init?.headers instanceof Headers
        ? Object.fromEntries(init.headers.entries())
        : Array.isArray(init?.headers)
          ? Object.fromEntries(init.headers)
          : init?.headers),
    },
  });
  const data = (await response.json().catch(() => ({}))) as T & { readonly error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

export const buabotApi = {
  listBots: () =>
    apiJson<{
      readonly bots: ReadonlyArray<BotRecord>;
      readonly aguiReachable: boolean;
      readonly resources: AguiResources | null;
    }>("/bots"),

  createBot: (payload: CreateBotPayload) =>
    apiJson<{ readonly bot: BotRecord }>("/bots", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateBot: async (
    id: string,
    patch: Partial<CreateBotPayload> & {
      readonly status?: BotAvatarState;
      readonly linkedProjectId?: string | null;
      readonly linkedThreadId?: string | null;
      readonly linkedEnvironmentId?: string | null;
    },
  ) => {
    const encodedId = encodeURIComponent(id);
    const body = JSON.stringify(patch);
    try {
      return await apiJson<{ readonly bot: BotRecord }>(`/bots/${encodedId}`, {
        method: "PATCH",
        body,
      });
    } catch {
      return await apiJson<{ readonly bot: BotRecord }>(`/bots/${encodedId}/update`, {
        method: "POST",
        body,
      });
    }
  },

  deleteBot: async (id: string) => {
    const encodedId = encodeURIComponent(id);
    try {
      return await apiJson<{ readonly ok: boolean }>(`/bots/${encodedId}`, {
        method: "DELETE",
      });
    } catch {
      return await apiJson<{ readonly ok: boolean }>(`/bots/${encodedId}/delete`, {
        method: "POST",
      });
    }
  },

  sendMessage: (id: string, content: string) =>
    apiJson<{ readonly bot: BotRecord }>(`/bots/${encodeURIComponent(id)}/messages`, {
      method: "POST",
      body: JSON.stringify({ content }),
    }),

  getDesktop: (id: string) =>
    apiJson<{
      readonly running: boolean;
      readonly sessionName: string;
      readonly desktop: LiveDesktopSession | null;
    }>(`/bots/${encodeURIComponent(id)}/desktop`),

  startDesktop: (id: string, options?: { readonly url?: string; readonly lite?: boolean }) =>
    apiJson<{
      readonly ok: boolean;
      readonly desktop: LiveDesktopSession | null;
      readonly warning?: string | null;
    }>(`/bots/${encodeURIComponent(id)}/desktop/start`, {
      method: "POST",
      body: JSON.stringify(options ?? {}),
    }),

  stopDesktop: (id: string) =>
    apiJson<{ readonly ok: boolean }>(`/bots/${encodeURIComponent(id)}/desktop/stop`, {
      method: "POST",
    }),

  openInDesktop: (id: string, input: { readonly url?: string; readonly app?: string }) =>
    apiJson<Record<string, unknown>>(`/bots/${encodeURIComponent(id)}/desktop/open`, {
      method: "POST",
      body: JSON.stringify(input),
    }),

  pressKeyInDesktop: (id: string, keys: string) =>
    apiJson<Record<string, unknown>>(`/bots/${encodeURIComponent(id)}/desktop/key`, {
      method: "POST",
      body: JSON.stringify({ keys }),
    }),

  browserNavigateInDesktop: (id: string, url: string) =>
    apiJson<Record<string, unknown>>(`/bots/${encodeURIComponent(id)}/desktop/browser/navigate`, {
      method: "POST",
      body: JSON.stringify({ url }),
    }),

  execInDesktop: (id: string, command: string) =>
    apiJson<{ readonly stdout?: string; readonly stderr?: string; readonly returncode?: number }>(
      `/bots/${encodeURIComponent(id)}/desktop/exec`,
      {
        method: "POST",
        body: JSON.stringify({ command }),
      },
    ),

  windowAction: (id: string, action: string) =>
    apiJson<Record<string, unknown>>(`/bots/${encodeURIComponent(id)}/desktop/window`, {
      method: "POST",
      body: JSON.stringify({ action }),
    }),

  needHuman: (id: string, reason: string) =>
    apiJson<Record<string, unknown>>(`/bots/${encodeURIComponent(id)}/desktop/need-human`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),

  resumeHuman: (id: string) =>
    apiJson<Record<string, unknown>>(`/bots/${encodeURIComponent(id)}/desktop/resume`, {
      method: "POST",
    }),

  syncBack: (id: string) =>
    apiJson<Record<string, unknown>>(`/bots/${encodeURIComponent(id)}/desktop/sync-back`, {
      method: "POST",
    }),

  listPlatforms: () =>
    apiJson<{ readonly platforms: ReadonlyArray<DesktopPlatformInfo> }>("/platforms"),

  listDevices: (sessionName?: string) =>
    apiJson<{
      readonly ok: boolean;
      readonly devices: ReadonlyArray<MobileDeviceInfo>;
      readonly android?: {
        readonly sdk?: {
          readonly ready?: boolean;
          readonly can_create_avd?: boolean;
          readonly sdk_root?: string | null;
        };
      };
      readonly ios_usb?: {
        readonly installed?: boolean;
        readonly tool?: string | null;
        readonly install_hint?: string;
      };
      readonly ios?: { readonly error?: string | null };
      readonly harnesses?: {
        readonly recommended_android?: string;
        readonly recommended_ios?: string;
      };
    }>(sessionName ? `/devices?session=${encodeURIComponent(sessionName)}` : "/devices"),

  createLightweightAndroidAvd: (input?: { readonly name?: string; readonly ramMb?: number }) =>
    apiJson<{
      readonly ok: boolean;
      readonly avd_name?: string;
      readonly ram_mb?: number;
      readonly resolution?: string;
    }>("/devices/android/create-lightweight", {
      method: "POST",
      body: JSON.stringify(input ?? {}),
    }),

  bootAndroidAvd: (avdName: string, ramMb = 1536) =>
    apiJson<{ readonly ok: boolean; readonly pid?: number }>("/devices/android/boot", {
      method: "POST",
      body: JSON.stringify({ avdName, ramMb }),
    }),

  stopAndroidDevice: (serial: string) =>
    apiJson<{ readonly ok: boolean }>(`/devices/android/${encodeURIComponent(serial)}/stop`, {
      method: "POST",
    }),

  androidKey: (serial: string, key: string) =>
    apiJson<{ readonly ok: boolean }>(`/devices/android/${encodeURIComponent(serial)}/key`, {
      method: "POST",
      body: JSON.stringify({ key }),
    }),

  bootSimulator: (botId: string, device: string) =>
    apiJson<{ readonly ok: boolean; readonly udid?: string }>(
      `/bots/${encodeURIComponent(botId)}/desktop/simulators/boot`,
      { method: "POST", body: JSON.stringify({ device }) },
    ),

  launchWsmManager: () =>
    apiJson<{ readonly ok: boolean; readonly manager?: string }>("/platforms/wsm/launch-manager", {
      method: "POST",
    }),

  openAuthSpace: (input: { readonly url: string; readonly label: string }) =>
    apiJson<{
      readonly ok: boolean;
      readonly sessionName: string;
      readonly desktop: LiveDesktopSession | null;
    }>("/auth-space/open", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  closeAuthSpace: () =>
    apiJson<{ readonly ok: boolean }>("/auth-space/close", {
      method: "POST",
    }),

  listGmailAccounts: () =>
    apiJson<{
      readonly accounts: ReadonlyArray<{
        readonly id: string;
        readonly email: string;
        readonly displayName: string;
        readonly authType: "oauth" | "app_password";
        readonly dailyLimit: number;
        readonly sentToday: number;
        readonly remainingToday: number;
        readonly status: string;
      }>;
      readonly hasGoogleOAuth: boolean;
      readonly clientId: string;
      readonly redirectUri: string;
    }>("/gmail/accounts"),

  startGmailOAuth: () =>
    apiJson<{ readonly url: string; readonly redirectUri: string }>("/gmail/oauth/start"),

  saveGmailOAuthConfig: (input: { readonly clientId: string; readonly clientSecret: string }) =>
    apiJson<{ readonly ok: boolean; readonly hasGoogleOAuth: boolean }>("/gmail/oauth/config", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  addGmailAppPassword: (input: {
    readonly email: string;
    readonly appPassword: string;
    readonly displayName?: string;
    readonly dailyLimit?: number;
  }) =>
    apiJson<{ readonly ok: boolean; readonly email: string; readonly totalMailboxes: number }>(
      "/gmail/app-password",
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    ),

  removeGmailAccount: (email: string) =>
    apiJson<{ readonly ok: boolean }>(`/gmail/accounts/${encodeURIComponent(email)}`, {
      method: "DELETE",
    }),

  getPasswordsSummary: () =>
    apiJson<{ readonly total: number; readonly domains: ReadonlyArray<string> }>(
      "/passwords/summary",
    ),

  importPasswordsCsv: (csv: string) =>
    apiJson<{
      readonly ok: boolean;
      readonly imported: number;
      readonly total: number;
      readonly syncedProfiles?: number;
      readonly domains: ReadonlyArray<string>;
    }>("/passwords/import-csv", {
      method: "POST",
      body: JSON.stringify({ csv }),
    }),

  getLeadWorkspace: () =>
    apiJson<{ readonly workspace: LeadFinderWorkspaceRecord }>("/leads/workspace"),

  linkLeadWorkspace: (link: {
    readonly linkedEnvironmentId: string | null;
    readonly linkedProjectId: string | null;
    readonly linkedThreadId: string | null;
  }) =>
    apiJson<{ readonly workspace: LeadFinderWorkspaceRecord }>("/leads/workspace", {
      method: "PATCH",
      body: JSON.stringify(link),
    }),

  listLeadTabs: () => apiJson<{ readonly tabs: ReadonlyArray<LeadTabRecord> }>("/leads/tabs"),

  createLeadTab: (title?: string) =>
    apiJson<{ readonly tab: LeadTabRecord; readonly tabs: ReadonlyArray<LeadTabRecord> }>(
      "/leads/tabs",
      {
        method: "POST",
        body: JSON.stringify(title ? { title } : {}),
      },
    ),

  renameLeadTab: (tabId: string, title: string) =>
    apiJson<{ readonly tab: LeadTabRecord }>(`/leads/tabs/${encodeURIComponent(tabId)}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }),

  linkLeadTabThread: (
    tabId: string,
    link: {
      readonly linkedEnvironmentId: string | null;
      readonly linkedProjectId: string | null;
      readonly linkedThreadId: string | null;
    },
  ) =>
    apiJson<{ readonly tab: LeadTabRecord }>(`/leads/tabs/${encodeURIComponent(tabId)}`, {
      method: "PATCH",
      body: JSON.stringify(link),
    }),

  deleteLeadTab: (tabId: string) =>
    apiJson<{ readonly ok: boolean; readonly tabs: ReadonlyArray<LeadTabRecord> }>(
      `/leads/tabs/${encodeURIComponent(tabId)}`,
      { method: "DELETE" },
    ),

  chatLeadTab: (tabId: string, prompt: string) =>
    apiJson<{ readonly tab: LeadTabRecord }>(`/leads/tabs/${encodeURIComponent(tabId)}/chat`, {
      method: "POST",
      body: JSON.stringify({ prompt }),
    }),

  stopLeadTab: (tabId: string) =>
    apiJson<{ readonly tab: LeadTabRecord }>(`/leads/tabs/${encodeURIComponent(tabId)}/stop`, {
      method: "POST",
    }),

  deleteLeadItem: (tabId: string, leadId: string) =>
    apiJson<{ readonly tab: LeadTabRecord }>(
      `/leads/tabs/${encodeURIComponent(tabId)}/leads/${encodeURIComponent(leadId)}`,
      { method: "DELETE" },
    ),

  shareLeadTabToBot: (tabId: string, botId: string) =>
    apiJson<{
      readonly ok: boolean;
      readonly botId: string;
      readonly botName: string;
      readonly tabId: string;
      readonly tabTitle: string;
      readonly filename: string;
      readonly filePath: string;
      readonly count: number;
      readonly verifiedCount: number;
      readonly phoneCount: number;
      readonly prompt: string;
    }>(`/leads/tabs/${encodeURIComponent(tabId)}/share`, {
      method: "POST",
      body: JSON.stringify({ botId }),
    }),

  listEmails: (params?: {
    readonly botId?: string;
    readonly direction?: "all" | "outbound" | "inbound";
    readonly limit?: number;
  }) => {
    const search = new URLSearchParams();
    if (params?.botId) search.set("botId", params.botId);
    if (params?.direction) search.set("direction", params.direction);
    if (params?.limit) search.set("limit", String(params.limit));
    const qs = search.toString();
    return apiJson<{
      readonly messages: ReadonlyArray<BotEmailMessageRecord>;
      readonly accounts: ReadonlyArray<{
        readonly id: string;
        readonly email: string;
        readonly displayName: string;
      }>;
    }>(qs ? `/emails?${qs}` : "/emails");
  },

  syncEmails: () =>
    apiJson<{
      readonly ok: boolean;
      readonly syncedCount: number;
      readonly totalMessages: number;
      readonly errors: ReadonlyArray<string>;
    }>("/emails/sync", { method: "POST" }),
};
