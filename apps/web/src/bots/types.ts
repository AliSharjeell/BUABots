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

export interface BotDesktopConfig {
  readonly sessionName: string;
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
};
