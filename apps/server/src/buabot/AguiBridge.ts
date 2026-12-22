import * as NodeOS from "node:os";

import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";
import { HttpClient, HttpClientRequest } from "effect/http";

import { parseJsonOrNull, stringifyJson } from "./jsonCodec.ts";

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
  readonly os_platform?: string;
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
  readonly lease?: {
    readonly agent_id?: string;
    readonly expires_at?: string;
  } | null;
}

export interface AguiJsonResult<T> {
  readonly ok: boolean;
  readonly status: number;
  readonly data: T | null;
  readonly error?: string;
}

export interface AguiBridgeHandle {
  readonly baseUrl: string;
  readonly ensureDaemon: () => Effect.Effect<boolean>;
  readonly health: () => Effect.Effect<AguiHealthResponse>;
  readonly listPlatforms: () => Effect.Effect<
    AguiJsonResult<{ readonly platforms: ReadonlyArray<Record<string, unknown>> }>
  >;
  readonly launchWsmManager: () => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly listDevices: (
    sessionName?: string,
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly createLightweightAndroidAvd: (input?: {
    readonly name?: string;
    readonly ramMb?: number;
  }) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly bootAndroidAvd: (
    avdName: string,
    ramMb?: number,
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly stopAndroidDevice: (
    serial: string,
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly androidState: (
    serial: string,
    query?: string,
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly androidTap: (
    serial: string,
    input: { readonly ref?: string; readonly x?: number; readonly y?: number },
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly androidType: (
    serial: string,
    text: string,
    enter?: boolean,
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly androidKey: (
    serial: string,
    key: string,
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly androidOpen: (
    serial: string,
    target: string,
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly androidScreenshot: (
    serial: string,
    maxWidth?: number,
  ) => Effect.Effect<Uint8Array | null>;
  readonly listSimulators: (name: string) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly bootSimulator: (
    name: string,
    device: string,
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly iosSimulatorScreenshot: (
    name: string,
    udid: string,
    maxWidth?: number,
  ) => Effect.Effect<Uint8Array | null>;
  readonly iosUsbScreenshot: (udid: string, maxWidth?: number) => Effect.Effect<Uint8Array | null>;
  readonly iosUsbOpen: (
    udid: string,
    bundleId: string,
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly listGuis: () => Effect.Effect<{
    readonly ok: boolean;
    readonly guis: ReadonlyArray<AguiGuiSession>;
    readonly resources?: AguiResources;
    readonly error?: string;
  }>;
  readonly getGui: (name: string) => Effect.Effect<AguiGuiSession | null>;
  readonly spawnGui: (input: {
    readonly name: string;
    readonly agentId: string;
    readonly osPlatform?: string;
    readonly sshHost?: string;
    readonly sshPort?: number;
    readonly sshUser?: string;
    readonly sshKey?: string;
    readonly width?: number;
    readonly height?: number;
    readonly url?: string;
    readonly browser?: string;
    readonly lite?: boolean;
  }) => Effect.Effect<
    AguiJsonResult<{ readonly gui: AguiGuiSession; readonly resource_warning?: string }>
  >;
  readonly stopGui: (name: string) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly releaseGui: (name: string) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly openInGui: (
    name: string,
    input: {
      readonly url?: string;
      readonly app?: string;
      readonly command?: string;
      readonly agentId?: string;
    },
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly execInGui: (
    name: string,
    input: { readonly command: string; readonly timeout?: number; readonly agentId?: string },
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly clickInGui: (
    name: string,
    input: {
      readonly x?: number;
      readonly y?: number;
      readonly elementToken?: string;
      readonly pid?: number;
      readonly button?: string;
      readonly clicks?: number;
      readonly agentId?: string;
    },
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly setValueInGui: (
    name: string,
    input: { readonly elementToken: string; readonly value: string; readonly pid?: number },
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly verifyInGui: (
    name: string,
    input: {
      readonly expect: ReadonlyArray<Record<string, unknown>>;
      readonly pid?: number;
      readonly windowId?: number;
    },
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly parseScreen: (name: string) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly browserState: (
    name: string,
    options?: { readonly query?: string; readonly maxRefs?: number },
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly browserClick: (
    name: string,
    ref: string,
    inputRoute?: "trusted" | "dom_event",
    agentId?: string,
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly browserType: (
    name: string,
    input: {
      readonly ref: string;
      readonly text: string;
      readonly replace?: boolean;
      readonly enter?: boolean;
    },
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly browserNavigate: (
    name: string,
    url: string,
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly browserUpload: (
    name: string,
    filePath: string,
    selector?: string,
    agentId?: string,
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly openbuaCommand: (
    name: string,
    payload: { readonly op: string; readonly args?: Record<string, unknown> },
    agentId?: string,
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly typeInGui: (
    name: string,
    input: { readonly text: string; readonly enter?: boolean; readonly agentId?: string },
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly pressKeyInGui: (
    name: string,
    input: { readonly keys: string; readonly agentId?: string },
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly windowAction: (
    name: string,
    input: { readonly action: string; readonly agentId?: string },
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly needHuman: (
    name: string,
    reason: string,
  ) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly resumeHuman: (name: string) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly syncBack: (name: string) => Effect.Effect<AguiJsonResult<Record<string, unknown>>>;
  readonly screenshot: (
    name: string,
    maxWidth?: number,
    format?: "png" | "jpeg",
  ) => Effect.Effect<Uint8Array | null>;
}

export const makeAguiBridge = Effect.fn("AguiBridge.make")(function* (rawBaseUrl?: string) {
  const client = yield* HttpClient.HttpClient;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const baseUrl = (rawBaseUrl?.trim() || DEFAULT_AGUI_URL).replace(/\/+$/, "");
  const bootLock = yield* Semaphore.make(1);

  const resolveAguiCli = Effect.fn("AguiBridge.resolveAguiCli")(function* () {
    const home = NodeOS.homedir();
    const candidates = [
      path.join(home, ".agent-gui-terminal", "win-venv", "Scripts", "agui.exe"),
      path.join(home, ".agent-gui-terminal", "venv", "bin", "agui"),
      path.join(home, ".local", "bin", "agui"),
    ];
    for (const candidate of candidates) {
      const exists = yield* fs.exists(candidate).pipe(Effect.orElseSucceed(() => false));
      if (exists) {
        return { command: candidate, shell: false as const };
      }
    }
    return { command: "agui", shell: true as const };
  });

  const requestJson = Effect.fn("AguiBridge.requestJson")(function* <T>(
    method: "GET" | "POST" | "DELETE",
    path: string,
    body?: Record<string, unknown>,
    timeoutSeconds = 25,
  ): Effect.fn.Return<AguiJsonResult<T>> {
    const url = `${baseUrl}${path}`;
    const baseReq =
      method === "POST"
        ? HttpClientRequest.post(url)
        : method === "DELETE"
          ? HttpClientRequest.delete(url)
          : HttpClientRequest.get(url);
    const encodedBody = body !== undefined ? yield* stringifyJson(body) : null;
    const req =
      encodedBody !== null
        ? HttpClientRequest.bodyText(baseReq, encodedBody, "application/json")
        : baseReq;

    const maybeRes = yield* client.execute(req).pipe(
      Effect.timeoutOption(Duration.seconds(timeoutSeconds)),
      Effect.orElseSucceed(() => Option.none()),
    );
    if (Option.isNone(maybeRes)) {
      return { ok: false, status: 503, data: null, error: "agent-gui-terminal daemon unreachable" };
    }
    const res = maybeRes.value;
    const text = yield* res.text.pipe(Effect.orElseSucceed(() => ""));
    const parsed = text.length > 0 ? ((yield* parseJsonOrNull(text)) ?? { raw: text }) : null;
    if (res.status < 200 || res.status >= 300) {
      const detail =
        typeof parsed === "object" && parsed !== null && "detail" in parsed
          ? String((parsed as { detail: unknown }).detail)
          : text || `HTTP ${res.status}`;
      return { ok: false, status: res.status, data: null, error: detail };
    }
    return { ok: true, status: res.status, data: parsed as T };
  });

  const ensureDaemon = Effect.fn("AguiBridge.ensureDaemon")(function* () {
    const fastPing = yield* requestJson<{ readonly ok?: boolean }>("GET", "/api/ping");
    if (fastPing.ok) return true;
    const ping = yield* requestJson<{ readonly ok?: boolean }>("GET", "/api/health");
    if (ping.ok) return true;

    return yield* bootLock.withPermits(1)(
      Effect.gen(function* () {
        const recheckBefore = yield* requestJson<{ readonly ok?: boolean }>("GET", "/api/ping");
        if (recheckBefore.ok) return true;

        // Running `agui health` boots the WSL/Linux daemon on port 7800 automatically when stopped.
        const cli = yield* resolveAguiCli();
        yield* Effect.scoped(
          Effect.gen(function* () {
            const proc = yield* spawner.spawn(
              ChildProcess.make(cli.command, ["health"], { shell: cli.shell }),
            );
            yield* proc.exitCode;
          }),
        ).pipe(
          Effect.timeoutOption(Duration.seconds(22)),
          Effect.catchCause((cause) =>
            Effect.logWarning("AguiBridge.ensureDaemon CLI boot failed", {
              command: cli.command,
              cause,
            }),
          ),
        );

        const recheck = yield* requestJson<{ readonly ok?: boolean }>("GET", "/api/ping");
        if (recheck.ok) return true;
        const fallbackRecheck = yield* requestJson<{ readonly ok?: boolean }>("GET", "/api/health");
        return fallbackRecheck.ok;
      }),
    );
  });

  const handle: AguiBridgeHandle = {
    baseUrl,
    ensureDaemon,
    health: () =>
      Effect.map(
        requestJson<Omit<AguiHealthResponse, "reachable" | "aguiUrl">>("GET", "/api/health"),
        (result): AguiHealthResponse => {
          if (!result.ok || result.data === null) {
            return {
              ok: false,
              reachable: false,
              aguiUrl: baseUrl,
              error: result.error ?? "agent-gui-terminal daemon is not reachable",
            };
          }
          return {
            ...result.data,
            ok: Boolean(result.data.ok),
            reachable: true,
            aguiUrl: baseUrl,
          };
        },
      ),

    listGuis: () =>
      Effect.map(
        requestJson<{
          readonly guis?: ReadonlyArray<AguiGuiSession>;
          readonly resources?: AguiResources;
        }>("GET", "/api/guis"),
        (result) => {
          if (!result.ok || result.data === null) {
            return { ok: false, guis: [], ...(result.error ? { error: result.error } : {}) };
          }
          return {
            ok: true,
            guis: result.data.guis ?? [],
            ...(result.data.resources ? { resources: result.data.resources } : {}),
          };
        },
      ),

    getGui: (name) =>
      Effect.map(
        requestJson<{ readonly gui?: AguiGuiSession }>(
          "GET",
          `/api/guis/${encodeURIComponent(name)}`,
        ),
        (result) => {
          if (!result.ok || result.data === null) return null;
          return result.data.gui ?? (result.data as unknown as AguiGuiSession);
        },
      ),

    spawnGui: Effect.fn("AguiBridge.spawnGui")(function* (input) {
      yield* ensureDaemon();
      const startupUrl = input.url?.trim() ?? "";
      // Do not lock an exclusive agent_id lease on spawn so any provider CLI/agent driving this bot can control the desktop.
      return yield* requestJson<{
        readonly gui: AguiGuiSession;
        readonly resource_warning?: string;
      }>("POST", "/api/guis", {
        name: input.name,
        ...(input.osPlatform ? { os_platform: input.osPlatform } : {}),
        ...(input.sshHost ? { ssh_host: input.sshHost } : {}),
        ...(input.sshPort !== undefined ? { ssh_port: input.sshPort } : {}),
        ...(input.sshUser ? { ssh_user: input.sshUser } : {}),
        ...(input.sshKey ? { ssh_key: input.sshKey } : {}),
        width: input.width ?? 1280,
        height: input.height ?? 800,
        // Merge shared logged-in cookies and session vault from master without overwriting newer bot logins.
        from_master: true,
        launch_browser: startupUrl.length > 0 || input.name.startsWith("buabot-"),
        browser: input.browser ?? "chrome",
        lite: input.lite ?? false,
        ...(startupUrl.length > 0 ? { url: startupUrl } : {}),
      });
    }),

    stopGui: (name) =>
      requestJson<Record<string, unknown>>(
        "DELETE",
        `/api/guis/${encodeURIComponent(name)}?force=true`,
      ),

    releaseGui: (name) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/guis/${encodeURIComponent(name)}/release`,
        { force: true },
      ),

    openInGui: (name, input) =>
      requestJson<Record<string, unknown>>("POST", `/api/guis/${encodeURIComponent(name)}/open`, {
        url: input.url,
        app: input.app,
        command: input.command,
      }),

    execInGui: (name, input) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/guis/${encodeURIComponent(name)}/exec`,
        {
          command: input.command,
          timeout: input.timeout ?? 20,
          ...(input.agentId ? { agent_id: input.agentId } : {}),
        },
        (input.timeout ?? 20) + 5,
      ),

    clickInGui: (name, input) =>
      requestJson<Record<string, unknown>>("POST", `/api/guis/${encodeURIComponent(name)}/click`, {
        ...(input.x !== undefined ? { x: input.x } : {}),
        ...(input.y !== undefined ? { y: input.y } : {}),
        ...(input.elementToken !== undefined ? { element_token: input.elementToken } : {}),
        ...(input.pid !== undefined ? { pid: input.pid } : {}),
        button: input.button ?? "left",
        clicks: input.clicks ?? 1,
        smooth: true,
      }),

    setValueInGui: (name, input) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/guis/${encodeURIComponent(name)}/set-value`,
        {
          element_token: input.elementToken,
          value: input.value,
          ...(input.pid !== undefined ? { pid: input.pid } : {}),
        },
      ),

    verifyInGui: (name, input) =>
      requestJson<Record<string, unknown>>("POST", `/api/guis/${encodeURIComponent(name)}/verify`, {
        expect: input.expect,
        ...(input.pid !== undefined ? { pid: input.pid } : {}),
        ...(input.windowId !== undefined ? { window_id: input.windowId } : {}),
      }),

    parseScreen: (name) =>
      requestJson<Record<string, unknown>>("GET", `/api/guis/${encodeURIComponent(name)}/parse`),

    browserState: (name, options) => {
      const params = new URLSearchParams();
      if (options?.query) params.set("query", options.query);
      if (options?.maxRefs) params.set("max_refs", String(options.maxRefs));
      const qs = params.toString();
      return requestJson<Record<string, unknown>>(
        "GET",
        `/api/guis/${encodeURIComponent(name)}/browser/state${qs ? `?${qs}` : ""}`,
      );
    },

    browserClick: (name, ref, inputRoute = "trusted", agentId) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/guis/${encodeURIComponent(name)}/browser/click`,
        { ref, input_route: inputRoute, agent_id: agentId },
      ),

    browserType: (name, input) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/guis/${encodeURIComponent(name)}/browser/type`,
        {
          ref: input.ref,
          text: input.text,
          replace: input.replace ?? false,
          enter: input.enter ?? false,
        },
      ),

    browserNavigate: (name, url) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/guis/${encodeURIComponent(name)}/browser/navigate`,
        { url },
      ),

    browserUpload: (name, filePath, selector, agentId) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/guis/${encodeURIComponent(name)}/browser/upload`,
        {
          path: filePath,
          ...(selector ? { selector } : {}),
          ...(agentId ? { agent_id: agentId } : {}),
        },
      ),

    openbuaCommand: (name, payload, agentId) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/guis/${encodeURIComponent(name)}/openbua`,
        {
          op: payload.op,
          args: payload.args ?? {},
          ...(agentId ? { agent_id: agentId } : {}),
        },
        52,
      ),

    typeInGui: (name, input) =>
      requestJson<Record<string, unknown>>("POST", `/api/guis/${encodeURIComponent(name)}/type`, {
        text: input.text,
        enter: input.enter ?? false,
      }),

    pressKeyInGui: (name, input) =>
      requestJson<Record<string, unknown>>("POST", `/api/guis/${encodeURIComponent(name)}/key`, {
        keys: input.keys,
      }),

    windowAction: (name, input) =>
      requestJson<Record<string, unknown>>("POST", `/api/guis/${encodeURIComponent(name)}/window`, {
        action: input.action,
      }),

    needHuman: (name, reason) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/guis/${encodeURIComponent(name)}/need-human`,
        { reason },
      ),

    resumeHuman: (name) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/guis/${encodeURIComponent(name)}/resume`,
        {},
      ),

    syncBack: (name) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/guis/${encodeURIComponent(name)}/sync-back`,
      ),

    listPlatforms: Effect.fn("AguiBridge.listPlatforms")(function* () {
      return yield* requestJson<{ readonly platforms: ReadonlyArray<Record<string, unknown>> }>(
        "GET",
        "/api/platforms",
      );
    }),

    launchWsmManager: Effect.fn("AguiBridge.launchWsmManager")(function* () {
      yield* ensureDaemon();
      return yield* requestJson<Record<string, unknown>>(
        "POST",
        "/api/platforms/wsm/launch-manager",
        {},
      );
    }),

    listDevices: Effect.fn("AguiBridge.listDevices")(function* (sessionName?: string) {
      yield* ensureDaemon();
      const suffix = sessionName ? `?session=${encodeURIComponent(sessionName)}` : "";
      return yield* requestJson<Record<string, unknown>>("GET", `/api/devices${suffix}`);
    }),

    createLightweightAndroidAvd: Effect.fn("AguiBridge.createLightweightAndroidAvd")(
      function* (input?: { readonly name?: string; readonly ramMb?: number }) {
        yield* ensureDaemon();
        const url = `${baseUrl}/api/devices/android/create-lightweight`;
        const encoded = yield* stringifyJson({
          ...(input?.name ? { name: input.name } : {}),
          ...(input?.ramMb !== undefined ? { ram_mb: input.ramMb } : {}),
        });
        const req = HttpClientRequest.bodyText(
          HttpClientRequest.post(url),
          encoded,
          "application/json",
        );
        const maybeRes = yield* client.execute(req).pipe(
          Effect.timeoutOption(Duration.minutes(10)),
          Effect.orElseSucceed(() => Option.none()),
        );
        if (Option.isNone(maybeRes)) {
          return { ok: false, status: 504, data: null, error: "Android AVD download timed out" };
        }
        const res = maybeRes.value;
        const text = yield* res.text.pipe(Effect.orElseSucceed(() => ""));
        const parsed = text.length > 0 ? ((yield* parseJsonOrNull(text)) ?? { raw: text }) : null;
        if (res.status < 200 || res.status >= 300) {
          const detail =
            typeof parsed === "object" && parsed !== null && "detail" in parsed
              ? String((parsed as { detail: unknown }).detail)
              : text || `HTTP ${res.status}`;
          return { ok: false, status: res.status, data: null, error: detail };
        }
        return { ok: true, status: res.status, data: parsed as Record<string, unknown> };
      },
    ),

    bootAndroidAvd: (avdName, ramMb = 1536) =>
      requestJson<Record<string, unknown>>("POST", "/api/devices/android/boot", {
        avd_name: avdName,
        lightweight: true,
        ram_mb: ramMb,
      }),

    stopAndroidDevice: (serial) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/devices/android/${encodeURIComponent(serial)}/stop`,
        {},
      ),

    androidState: (serial, query) => {
      const qs = query ? `?query=${encodeURIComponent(query)}` : "";
      return requestJson<Record<string, unknown>>(
        "GET",
        `/api/devices/android/${encodeURIComponent(serial)}/state${qs}`,
      );
    },

    androidTap: (serial, input) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/devices/android/${encodeURIComponent(serial)}/tap`,
        {
          ...(input.ref ? { ref: input.ref } : {}),
          ...(input.x !== undefined ? { x: input.x } : {}),
          ...(input.y !== undefined ? { y: input.y } : {}),
        },
      ),

    androidType: (serial, text, enter = false) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/devices/android/${encodeURIComponent(serial)}/type`,
        { text, enter },
      ),

    androidKey: (serial, key) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/devices/android/${encodeURIComponent(serial)}/key`,
        { key },
      ),

    androidOpen: (serial, target) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/devices/android/${encodeURIComponent(serial)}/open`,
        { target },
      ),

    androidScreenshot: Effect.fn("AguiBridge.androidScreenshot")(function* (
      serial: string,
      maxWidth = 480,
    ) {
      const req = HttpClientRequest.get(
        `${baseUrl}/api/devices/android/${encodeURIComponent(serial)}/screenshot?fmt=jpeg&max_width=${maxWidth}&quality=72`,
      );
      const maybeRes = yield* client.execute(req).pipe(
        Effect.timeoutOption(Duration.seconds(12)),
        Effect.orElseSucceed(() => Option.none()),
      );
      if (Option.isNone(maybeRes)) return null;
      const res = maybeRes.value;
      if (res.status < 200 || res.status >= 300) return null;
      const buffer = yield* res.arrayBuffer.pipe(Effect.orElseSucceed(() => null));
      return buffer === null ? null : new Uint8Array(buffer);
    }),

    listSimulators: (name) =>
      requestJson<Record<string, unknown>>(
        "GET",
        `/api/guis/${encodeURIComponent(name)}/simulators`,
      ),

    bootSimulator: (name, device) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/guis/${encodeURIComponent(name)}/simulators/boot`,
        { device, open_app: true },
      ),

    iosSimulatorScreenshot: Effect.fn("AguiBridge.iosSimulatorScreenshot")(function* (
      name: string,
      udid: string,
      maxWidth = 480,
    ) {
      const req = HttpClientRequest.get(
        `${baseUrl}/api/guis/${encodeURIComponent(name)}/simulators/${encodeURIComponent(udid)}/screenshot?fmt=jpeg&max_width=${maxWidth}&quality=72`,
      );
      const maybeRes = yield* client.execute(req).pipe(
        Effect.timeoutOption(Duration.seconds(12)),
        Effect.orElseSucceed(() => Option.none()),
      );
      if (Option.isNone(maybeRes)) return null;
      const res = maybeRes.value;
      if (res.status < 200 || res.status >= 300) return null;
      const buffer = yield* res.arrayBuffer.pipe(Effect.orElseSucceed(() => null));
      return buffer === null ? null : new Uint8Array(buffer);
    }),

    iosUsbScreenshot: Effect.fn("AguiBridge.iosUsbScreenshot")(function* (
      udid: string,
      maxWidth = 480,
    ) {
      const req = HttpClientRequest.get(
        `${baseUrl}/api/devices/ios-usb/${encodeURIComponent(udid)}/screenshot?fmt=jpeg&max_width=${maxWidth}&quality=72`,
      );
      const maybeRes = yield* client.execute(req).pipe(
        Effect.timeoutOption(Duration.seconds(12)),
        Effect.orElseSucceed(() => Option.none()),
      );
      if (Option.isNone(maybeRes)) return null;
      const res = maybeRes.value;
      if (res.status < 200 || res.status >= 300) return null;
      const buffer = yield* res.arrayBuffer.pipe(Effect.orElseSucceed(() => null));
      return buffer === null ? null : new Uint8Array(buffer);
    }),

    iosUsbOpen: (udid, bundleId) =>
      requestJson<Record<string, unknown>>(
        "POST",
        `/api/devices/ios-usb/${encodeURIComponent(udid)}/open`,
        { bundle_id: bundleId },
      ),

    screenshot: Effect.fn("AguiBridge.screenshot")(function* (
      name: string,
      maxWidth = 960,
      format: "png" | "jpeg" = "png",
    ) {
      const req = HttpClientRequest.get(
        `${baseUrl}/api/guis/${encodeURIComponent(name)}/screenshot?fmt=${format}&max_width=${maxWidth}&quality=72`,
      );
      const maybeRes = yield* client.execute(req).pipe(
        Effect.timeoutOption(Duration.seconds(15)),
        Effect.orElseSucceed(() => Option.none()),
      );
      if (Option.isNone(maybeRes)) return null;
      const res = maybeRes.value;
      if (res.status < 200 || res.status >= 300) return null;
      const buffer = yield* res.arrayBuffer.pipe(Effect.orElseSucceed(() => null));
      return buffer === null ? null : new Uint8Array(buffer);
    }),
  };

  return handle;
});
