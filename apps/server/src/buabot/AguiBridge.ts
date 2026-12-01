const DEFAULT_AGUI_URL = "http://127.0.0.1:7800";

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
  readonly recommended_resolution?: string;
  readonly recommended_browser?: string;
  readonly advice?: string;
}

export interface AguiHealthResponse {
  readonly ok: boolean;
  readonly reachable: boolean;
  readonly aguiUrl: string;
  readonly version?: string;
  readonly sessions_total?: number;
  readonly sessions_active?: number;
  readonly cua_driver_installed?: boolean;
  readonly resources?: AguiResources;
  readonly error?: string;
}

export interface AguiGuiSession {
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
  readonly lease?: {
    readonly agent_id?: string;
    readonly expires_at?: string;
  } | null;
}

export class AguiBridge {
  readonly baseUrl: string;

  constructor(baseUrl?: string) {
    this.baseUrl = (baseUrl?.trim() || DEFAULT_AGUI_URL).replace(/\/+$/, "");
  }

  private async requestJson<T>(
    path: string,
    init?: RequestInit,
  ): Promise<{ readonly ok: boolean; readonly status: number; readonly data: T | null; readonly error?: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25_000);
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          ...(init?.body ? { "content-type": "application/json" } : {}),
          ...(init?.headers instanceof Headers
            ? Object.fromEntries(init.headers.entries())
            : Array.isArray(init?.headers)
              ? Object.fromEntries(init.headers)
              : init?.headers),
        },
      });
      const text = await response.text();
      let parsed: unknown = null;
      if (text.length > 0) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = { raw: text };
        }
      }
      if (!response.ok) {
        const detail =
          typeof parsed === "object" && parsed !== null && "detail" in parsed
            ? String((parsed as { detail: unknown }).detail)
            : text || `HTTP ${response.status}`;
        return { ok: false, status: response.status, data: null, error: detail };
      }
      return { ok: true, status: response.status, data: parsed as T };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, status: 503, data: null, error: message };
    } finally {
      clearTimeout(timer);
    }
  }

  async health(): Promise<AguiHealthResponse> {
    const result = await this.requestJson<Omit<AguiHealthResponse, "reachable" | "aguiUrl">>("/api/health");
    if (!result.ok || result.data === null) {
      return {
        ok: false,
        reachable: false,
        aguiUrl: this.baseUrl,
        error: result.error ?? "agent-gui-terminal daemon is not reachable",
      };
    }
    return {
      ...result.data,
      ok: Boolean(result.data.ok),
      reachable: true,
      aguiUrl: this.baseUrl,
    };
  }

  async listGuis(): Promise<{
    readonly ok: boolean;
    readonly guis: ReadonlyArray<AguiGuiSession>;
    readonly resources?: AguiResources;
    readonly error?: string;
  }> {
    const result = await this.requestJson<{
      readonly guis?: ReadonlyArray<AguiGuiSession>;
      readonly resources?: AguiResources;
    }>("/api/guis");
    if (!result.ok || result.data === null) {
      return { ok: false, guis: [], ...(result.error ? { error: result.error } : {}) };
    }
    return {
      ok: true,
      guis: result.data.guis ?? [],
      ...(result.data.resources ? { resources: result.data.resources } : {}),
    };
  }

  async getGui(name: string): Promise<AguiGuiSession | null> {
    const result = await this.requestJson<{ readonly gui?: AguiGuiSession }>(
      `/api/guis/${encodeURIComponent(name)}`,
    );
    if (!result.ok || result.data === null) return null;
    return result.data.gui ?? (result.data as unknown as AguiGuiSession);
  }

  async spawnGui(input: {
    readonly name: string;
    readonly agentId: string;
    readonly width?: number;
    readonly height?: number;
    readonly url?: string;
    readonly browser?: string;
    readonly lite?: boolean;
  }) {
    return this.requestJson<{ readonly gui: AguiGuiSession; readonly resource_warning?: string }>(
      "/api/guis",
      {
        method: "POST",
        body: JSON.stringify({
          name: input.name,
          agent_id: input.agentId,
          width: input.width ?? 1280,
          height: input.height ?? 800,
          launch_browser: true,
          browser: input.browser ?? "chrome",
          lite: input.lite ?? false,
          url: input.url || undefined,
        }),
      },
    );
  }

  async stopGui(name: string) {
    return this.requestJson<Record<string, unknown>>(
      `/api/guis/${encodeURIComponent(name)}`,
      { method: "DELETE" },
    );
  }

  async openInGui(
    name: string,
    input: {
      readonly url?: string;
      readonly app?: string;
      readonly command?: string;
      readonly agentId?: string;
    },
  ) {
    return this.requestJson<Record<string, unknown>>(
      `/api/guis/${encodeURIComponent(name)}/open`,
      {
        method: "POST",
        body: JSON.stringify({
          url: input.url,
          app: input.app,
          command: input.command,
          agent_id: input.agentId,
        }),
      },
    );
  }

  async execInGui(
    name: string,
    input: { readonly command: string; readonly timeout?: number; readonly agentId?: string },
  ) {
    return this.requestJson<Record<string, unknown>>(
      `/api/guis/${encodeURIComponent(name)}/exec`,
      {
        method: "POST",
        body: JSON.stringify({
          command: input.command,
          timeout: input.timeout ?? 20,
          agent_id: input.agentId,
        }),
      },
    );
  }

  async clickInGui(
    name: string,
    input: { readonly x: number; readonly y: number; readonly button?: string; readonly clicks?: number; readonly agentId?: string },
  ) {
    return this.requestJson<Record<string, unknown>>(
      `/api/guis/${encodeURIComponent(name)}/click`,
      {
        method: "POST",
        body: JSON.stringify({
          x: input.x,
          y: input.y,
          button: input.button ?? "left",
          clicks: input.clicks ?? 1,
          smooth: true,
          agent_id: input.agentId,
        }),
      },
    );
  }

  async typeInGui(
    name: string,
    input: { readonly text: string; readonly enter?: boolean; readonly agentId?: string },
  ) {
    return this.requestJson<Record<string, unknown>>(
      `/api/guis/${encodeURIComponent(name)}/type`,
      {
        method: "POST",
        body: JSON.stringify({
          text: input.text,
          enter: input.enter ?? false,
          agent_id: input.agentId,
        }),
      },
    );
  }

  async pressKeyInGui(name: string, input: { readonly keys: string; readonly agentId?: string }) {
    return this.requestJson<Record<string, unknown>>(
      `/api/guis/${encodeURIComponent(name)}/key`,
      {
        method: "POST",
        body: JSON.stringify({
          keys: input.keys,
          agent_id: input.agentId,
        }),
      },
    );
  }

  async windowAction(name: string, input: { readonly action: string; readonly agentId?: string }) {
    return this.requestJson<Record<string, unknown>>(
      `/api/guis/${encodeURIComponent(name)}/window`,
      {
        method: "POST",
        body: JSON.stringify({
          action: input.action,
          agent_id: input.agentId,
        }),
      },
    );
  }

  async needHuman(name: string, reason: string) {
    return this.requestJson<Record<string, unknown>>(
      `/api/guis/${encodeURIComponent(name)}/need-human`,
      {
        method: "POST",
        body: JSON.stringify({ reason }),
      },
    );
  }

  async resumeHuman(name: string) {
    return this.requestJson<Record<string, unknown>>(
      `/api/guis/${encodeURIComponent(name)}/resume`,
      {
        method: "POST",
        body: JSON.stringify({}),
      },
    );
  }

  async syncBack(name: string) {
    return this.requestJson<Record<string, unknown>>(
      `/api/guis/${encodeURIComponent(name)}/sync-back`,
      { method: "POST" },
    );
  }

  async screenshot(name: string, maxWidth = 960): Promise<Uint8Array | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch(
        `${this.baseUrl}/api/guis/${encodeURIComponent(name)}/screenshot?fmt=png&max_width=${maxWidth}`,
        { signal: controller.signal },
      );
      if (!response.ok) return null;
      return new Uint8Array(await response.arrayBuffer());
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}
