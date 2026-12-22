import { AuthAccessWriteScope } from "@t3tools/contracts";
import { EnvironmentAuth } from "../auth/EnvironmentAuth.ts";
import { makeWindowsSpaces } from "./windowsSpaces.ts";
import { makeConnections } from "./BrowserConnections.ts";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Clock from "effect/Clock";
import * as Config from "effect/Config";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import {
  HttpClient,
  HttpClientRequest,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";

import * as ServerConfig from "../config.ts";
import { requestUrl } from "../requestUrl.ts";
import { makeAguiBridge, type AguiBridgeHandle } from "./AguiBridge.ts";
import { browserFiles } from "./browserFiles.ts";
import {
  makeBuabotStore,
  type BotAvatarConfig,
  type BotDesktopConfig,
  type BotRecord,
} from "./BuabotStore.ts";
import { createGtmBridge } from "./gtmBridge.ts";
import { parseJsonOrNull } from "./jsonCodec.ts";
import { createLeadFinderStore } from "./leadFinderStore.ts";
import { createPasswordVault } from "./passwordVault.ts";

export const BUABOT_ROUTE_PREFIX = "/api/buabot";

function jsonResponse(body: unknown, status = 200) {
  return HttpServerResponse.text(JSON.stringify(body), {
    status,
    contentType: "application/json",
    headers: { "cache-control": "no-store" },
  });
}

const readJsonBody = Effect.fn("BuabotHttp.readJsonBody")(function* (
  request: HttpServerRequest.HttpServerRequest,
) {
  const raw = yield* request.text.pipe(Effect.orElseSucceed(() => ""));
  if (!raw.trim()) return {} as Record<string, unknown>;
  const parsed = yield* parseJsonOrNull(raw);
  return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
});

const runBotSlashCommand = Effect.fn("BuabotHttp.runBotSlashCommand")(function* (input: {
  readonly bot: BotRecord;
  readonly text: string;
  readonly agui: AguiBridgeHandle;
}) {
  const trimmed = input.text.trim();
  const session = input.bot.desktop.sessionName;
  const nowMs = yield* Clock.currentTimeMillis;

  const ensureRunning = Effect.gen(function* () {
    const existing = yield* input.agui.getGui(session);
    if (existing) return existing;
    const spawned = yield* input.agui.spawnGui({
      name: session,
      agentId: input.bot.id,
      width: input.bot.desktop.width,
      height: input.bot.desktop.height,
      url: input.bot.desktop.defaultUrl,
      browser: input.bot.desktop.browser,
      lite: input.bot.desktop.lite,
    });
    if (!spawned.ok || !spawned.data?.gui) {
      return { error: spawned.error ?? "Failed to spawn mini-desktop" } as const;
    }
    return spawned.data.gui;
  });

  if (trimmed === "/help") {
    return {
      reply: [
        "Available mini-desktop commands:",
        "- `/start`: Boot my isolated Linux mini-desktop",
        "- `/stop`: Stop my mini-desktop",
        "- `/open <url>`: Open a URL in my Chrome browser",
        "- `/app <chrome|terminal|files|notes|calculator>`: Launch a desktop app",
        "- `/exec <command>`: Run a shell command inside my X11 desktop",
        "- `/type <text>`: Type text into the focused window",
        "- `/key <combo>`: Press a key or shortcut (e.g. `Return`, `ctrl+l`)",
        "- `/click <x> <y>`: Click coordinates on my screen",
        "- `/tile <left|right|maximize|tile-2>`: Tile windows Hyprland-style",
        "- `/shot`: Capture a fresh screenshot right into chat",
      ].join("\n"),
    };
  }

  if (trimmed === "/start") {
    const gui = yield* ensureRunning;
    if ("error" in gui) return { reply: `Could not boot mini-desktop: ${gui.error}` };
    return {
      reply: `Mini-desktop **${gui.name}** is running on display \`${gui.display ?? "ready"}\` (${gui.width ?? 1280}x${gui.height ?? 800}). Live preview is active on the right.`,
    };
  }

  if (trimmed === "/stop") {
    const res = yield* input.agui.stopGui(session);
    return {
      reply: res.ok
        ? `Stopped mini-desktop **${session}**.`
        : `Could not stop mini-desktop: ${res.error ?? "not running"}`,
    };
  }

  if (trimmed.startsWith("/open ")) {
    const url = trimmed.slice(6).trim();
    const normalizedUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    const gui = yield* ensureRunning;
    if ("error" in gui) return { reply: `Could not boot mini-desktop: ${gui.error}` };
    const res = yield* input.agui.openInGui(session, {
      url: normalizedUrl,
      agentId: input.bot.id,
    });
    if (!res.ok) return { reply: `Failed to open ${normalizedUrl}: ${res.error}` };
    return {
      reply: `Opened **${normalizedUrl}** inside my mini-desktop.`,
      screenshotUrl: `/api/buabot/bots/${encodeURIComponent(input.bot.id)}/desktop/screenshot?ts=${nowMs}`,
    };
  }

  if (trimmed.startsWith("/app ")) {
    const app = trimmed.slice(5).trim();
    const gui = yield* ensureRunning;
    if ("error" in gui) return { reply: `Could not boot mini-desktop: ${gui.error}` };
    const res = yield* input.agui.openInGui(session, { app, agentId: input.bot.id });
    if (!res.ok) return { reply: `Failed to launch ${app}: ${res.error}` };
    return {
      reply: `Launched **${app}** in my mini-desktop.`,
      screenshotUrl: `/api/buabot/bots/${encodeURIComponent(input.bot.id)}/desktop/screenshot?ts=${nowMs}`,
    };
  }

  if (trimmed.startsWith("/exec ")) {
    const command = trimmed.slice(6).trim();
    const gui = yield* ensureRunning;
    if ("error" in gui) return { reply: `Could not boot mini-desktop: ${gui.error}` };
    const res = yield* input.agui.execInGui(session, { command, agentId: input.bot.id });
    if (!res.ok) return { reply: `Command failed: ${res.error}` };
    const stdout = typeof res.data?.stdout === "string" ? res.data.stdout : "";
    const stderr = typeof res.data?.stderr === "string" ? res.data.stderr : "";
    const combined = [stdout, stderr].filter(Boolean).join("\n").trim();
    return {
      reply: `Executed \`${command}\` in **${session}**.`,
      output: combined || "(exit 0, no output)",
    };
  }

  if (trimmed.startsWith("/type ")) {
    const textToType = trimmed.slice(6);
    const gui = yield* ensureRunning;
    if ("error" in gui) return { reply: `Could not boot mini-desktop: ${gui.error}` };
    const res = yield* input.agui.typeInGui(session, {
      text: textToType,
      enter: true,
      agentId: input.bot.id,
    });
    if (!res.ok) return { reply: `Typing failed: ${res.error}` };
    return {
      reply: `Typed \`${textToType}\` into the focused window.`,
      screenshotUrl: `/api/buabot/bots/${encodeURIComponent(input.bot.id)}/desktop/screenshot?ts=${nowMs}`,
    };
  }

  if (trimmed.startsWith("/key ")) {
    const keys = trimmed.slice(5).trim();
    const gui = yield* ensureRunning;
    if ("error" in gui) return { reply: `Could not boot mini-desktop: ${gui.error}` };
    const res = yield* input.agui.pressKeyInGui(session, { keys, agentId: input.bot.id });
    if (!res.ok) return { reply: `Key press failed: ${res.error}` };
    return {
      reply: `Pressed \`${keys}\` inside my mini-desktop.`,
      screenshotUrl: `/api/buabot/bots/${encodeURIComponent(input.bot.id)}/desktop/screenshot?ts=${nowMs}`,
    };
  }

  if (trimmed.startsWith("/click ")) {
    const parts = trimmed.slice(7).trim().split(/\s+/);
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { reply: "Usage: `/click <x> <y>` (for example `/click 640 400`)." };
    }
    const gui = yield* ensureRunning;
    if ("error" in gui) return { reply: `Could not boot mini-desktop: ${gui.error}` };
    const res = yield* input.agui.clickInGui(session, { x, y, agentId: input.bot.id });
    if (!res.ok) return { reply: `Click failed: ${res.error}` };
    return {
      reply: `Clicked at **(${x}, ${y})** in my mini-desktop.`,
      screenshotUrl: `/api/buabot/bots/${encodeURIComponent(input.bot.id)}/desktop/screenshot?ts=${nowMs}`,
    };
  }

  if (trimmed.startsWith("/tile ")) {
    const action = trimmed.slice(6).trim();
    const gui = yield* ensureRunning;
    if ("error" in gui) return { reply: `Could not boot mini-desktop: ${gui.error}` };
    const res = yield* input.agui.windowAction(session, { action, agentId: input.bot.id });
    if (!res.ok) return { reply: `Window tiling failed: ${res.error}` };
    return {
      reply: `Applied window layout **${action}**.`,
      screenshotUrl: `/api/buabot/bots/${encodeURIComponent(input.bot.id)}/desktop/screenshot?ts=${nowMs}`,
    };
  }

  if (trimmed === "/shot" || trimmed === "/screenshot") {
    const gui = yield* ensureRunning;
    if ("error" in gui) return { reply: `Could not boot mini-desktop: ${gui.error}` };
    return {
      reply: `Captured live screenshot of **${session}**.`,
      screenshotUrl: `/api/buabot/bots/${encodeURIComponent(input.bot.id)}/desktop/screenshot?ts=${nowMs}`,
    };
  }

  const urlMatch = trimmed.match(
    /(?:open|go to|visit|browse)\s+(https?:\/\/\S+|[\w-]+\.[a-z]{2,}\S*)/i,
  );
  if (urlMatch?.[1]) {
    const rawUrl = urlMatch[1];
    const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    const gui = yield* ensureRunning;
    if ("error" in gui) return { reply: `Could not boot mini-desktop: ${gui.error}` };
    const res = yield* input.agui.openInGui(session, {
      url: normalizedUrl,
      agentId: input.bot.id,
    });
    if (!res.ok) return { reply: `I tried opening ${normalizedUrl}, but got: ${res.error}` };
    return {
      reply: `Done: opened **${normalizedUrl}** on my mini-desktop. Watch the live preview on the right.`,
      screenshotUrl: `/api/buabot/bots/${encodeURIComponent(input.bot.id)}/desktop/screenshot?ts=${nowMs}`,
    };
  }

  return {
    reply: `Got it! As **${input.bot.name}** (${input.bot.role}), I'm ready on my mini-desktop (\`${session}\`). Try \`/open <url>\`, \`/app terminal\`, \`/exec <cmd>\`, \`/shot\`, or type \`/help\` for all live desktop commands.`,
  };
});

const windowsTool = {
  name: "windows",
  description:
    "Control only this bot's private browser. Open a web tab, list or switch tabs. Use fractional preview coordinates and signed wheel ticks. files lists recent local items. upload needs an authorized folder, exact name and destination origin.",
  inputSchema: {
    type: "object",
    required: ["op"],
    properties: {
      op: {
        type: "string",
        enum: [
          "open",
          "switch",
          "list",
          "shot",
          "click",
          "scroll",
          "key",
          "type",
          "files",
          "upload",
          "close",
          "navigate",
          "back",
          "forward",
          "reload",
        ],
      },
      folder: { type: "string", enum: ["downloads", "desktop", "workspace"] },
      kind: { type: "string" },
      name: { type: "string" },
      origin: { type: "string" },
      selector: { type: "string" },
      app: { type: "string" },
      url: { type: "string" },
      id: { type: "integer" },
      x: { type: "number" },
      y: { type: "number" },
      delta: { type: "integer" },
      key: { type: "string" },
      text: { type: "string" },
    },
  },
};

export const layer = Layer.unwrap(
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    const aguiUrl = yield* Config.String("AGUI_URL").pipe(
      Config.withDefault("http://127.0.0.1:7800"),
      Effect.orElseSucceed(() => "http://127.0.0.1:7800"),
    );
    const store = yield* makeBuabotStore(config.stateDir, config.port);
    const clock = yield* Clock.Clock;
    const nowIso = () => DateTime.formatIso(DateTime.makeUnsafe(clock.currentTimeMillisUnsafe()));
    const gtm = createGtmBridge(config.stateDir, nowIso);
    const leads = createLeadFinderStore(config.stateDir, nowIso, { serverPort: config.port });
    const passwords = createPasswordVault(config.stateDir, nowIso);
    const auth = yield* EnvironmentAuth;
    const connections = yield* makeConnections();
    const windows = yield* makeWindowsSpaces(config.stateDir);
    yield* Effect.addFinalizer(() => Effect.promise(windows.close));
    const agui = yield* makeAguiBridge(aguiUrl);
    const httpClient = yield* HttpClient.HttpClient;

    const handler = Effect.fn("BuabotHttp.handler")(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const urlOption = requestUrl(request);
      if (Option.isNone(urlOption)) {
        return jsonResponse({ error: "Invalid request URL" }, 400);
      }

      const url = urlOption.value;
      const method = request.method.toUpperCase();
      const subPath = url.pathname.startsWith(BUABOT_ROUTE_PREFIX)
        ? url.pathname.slice(BUABOT_ROUTE_PREFIX.length) || "/"
        : "/";

      const agentCall = method === "POST" && /^\/bots\/[^/]+\/browser\/agent$/.test(subPath);
      const leadCliCall =
        subPath.startsWith("/leads/") &&
        leads.canAccessWithToken(request.headers["x-lead-finder-token"]);
      if (method !== "GET" && !agentCall && !leadCliCall) {
        const session = yield* auth
          .authenticateHttpRequest(request)
          .pipe(Effect.orElseSucceed(() => null));
        if (!session?.scopes.includes(AuthAccessWriteScope))
          return jsonResponse({ error: "Administrator sign-in required" }, 403);
      }
      if (method === "GET" && subPath === "/agui/health") {
        return jsonResponse(yield* agui.health());
      }

      const AUTH_SPACE_SESSION = "buabot-auth-space";
      if (method === "GET" && subPath === "/auth-space") {
        const desktop = yield* agui.getGui(AUTH_SPACE_SESSION);
        return jsonResponse({
          running: desktop !== null,
          sessionName: AUTH_SPACE_SESSION,
          desktop,
        });
      }
      if (method === "POST" && subPath === "/auth-space/open") {
        const body = yield* readJsonBody(request);
        const targetUrl = typeof body.url === "string" ? body.url.trim() : "";
        const label = typeof body.label === "string" ? body.label.trim() : "service";
        let desktop = yield* agui.getGui(AUTH_SPACE_SESSION);
        if (!desktop) {
          const spawned = yield* agui.spawnGui({
            name: AUTH_SPACE_SESSION,
            agentId: "buabot-auth-space",
            osPlatform: "linux",
            width: 1280,
            height: 800,
            url: targetUrl,
            browser: "chrome",
            lite: false,
          });
          if (!spawned.ok) {
            return jsonResponse({ ok: false, error: spawned.error }, spawned.status);
          }
          desktop = spawned.data?.gui ?? null;
        } else if (targetUrl) {
          yield* agui.openInGui(AUTH_SPACE_SESSION, { url: targetUrl });
        }
        yield* agui.needHuman(AUTH_SPACE_SESSION, `Sign in to ${label}`);
        const latest = (yield* agui.getGui(AUTH_SPACE_SESSION)) ?? desktop;
        return jsonResponse({ ok: true, sessionName: AUTH_SPACE_SESSION, desktop: latest });
      }
      if (method === "POST" && subPath === "/auth-space/close") {
        const currentAuth = yield* agui.getGui(AUTH_SPACE_SESSION);
        if (currentAuth) {
          yield* agui.syncBack(AUTH_SPACE_SESSION);
          yield* agui.resumeHuman(AUTH_SPACE_SESSION);
          yield* agui.stopGui(AUTH_SPACE_SESSION);
        }
        return jsonResponse({ ok: true });
      }

      const gmailRedirectUri = `${url.origin}${BUABOT_ROUTE_PREFIX}/gmail/oauth/callback`;
      if (method === "GET" && subPath === "/gmail/accounts") {
        const oauthStatus = gtm.getGoogleOAuthStatus();
        return jsonResponse({
          accounts: gtm.listPublicMailboxes(),
          hasGoogleOAuth: oauthStatus.hasGoogleOAuth,
          clientId: oauthStatus.clientId,
          redirectUri: gmailRedirectUri,
        });
      }
      if (method === "POST" && subPath === "/gmail/oauth/config") {
        const body = yield* readJsonBody(request);
        const saved = yield* Effect.sync(() => {
          try {
            return {
              status: 200,
              body: gtm.saveGoogleOAuthConfig(
                String(body.clientId ?? ""),
                String(body.clientSecret ?? ""),
              ),
            };
          } catch (err) {
            return {
              status: 400,
              body: { error: err instanceof Error ? err.message : String(err) },
            };
          }
        });
        return jsonResponse(saved.body, saved.status);
      }
      if (method === "GET" && subPath === "/gmail/oauth/start") {
        const started = yield* Effect.sync(() => {
          try {
            return { status: 200, body: gtm.buildGoogleOAuthUrl(gmailRedirectUri) };
          } catch (err) {
            return {
              status: 400,
              body: {
                error: err instanceof Error ? err.message : String(err),
                redirectUri: gmailRedirectUri,
              },
            };
          }
        });
        return jsonResponse(started.body, started.status);
      }
      if (method === "GET" && subPath === "/gmail/oauth/callback") {
        const code = url.searchParams.get("code") ?? "";
        const errParam = url.searchParams.get("error") ?? "";
        if (errParam || !code) {
          return HttpServerResponse.text(
            `<!doctype html><html><body style="background:#09090b;color:#f4f4f5;font-family:Inter,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><div style="text-align:center;border:1px solid #27272a;padding:28px 36px;border-radius:16px;background:#111214"><h2>Google Sign-In Cancelled</h2><p style="color:#a1a1aa">${errParam || "Missing authorization code."}</p></div></body></html>`,
            { status: 400, contentType: "text/html; charset=utf-8" },
          );
        }
        const completed = yield* Effect.promise(async () => {
          try {
            return {
              ok: true as const,
              data: await gtm.completeGoogleOAuthCallback(code, gmailRedirectUri),
            };
          } catch (err) {
            return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
          }
        });
        if (!completed.ok) {
          return HttpServerResponse.text(
            `<!doctype html><html><body style="background:#09090b;color:#f4f4f5;font-family:Inter,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><div style="text-align:center;border:1px solid #27272a;padding:28px 36px;border-radius:16px;background:#111214"><h2>Google OAuth Error</h2><pre style="color:#f87171">${completed.error}</pre></div></body></html>`,
            { status: 500, contentType: "text/html; charset=utf-8" },
          );
        }
        return HttpServerResponse.text(
          `<!doctype html><html><body style="background:#09090b;color:#f4f4f5;font-family:Inter,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><div style="text-align:center;border:1px solid #27272a;padding:32px 40px;border-radius:16px;background:#111214"><h2 style="margin:0 0 8px">Connected ${completed.data.email}</h2><p style="color:#a1a1aa;margin:0;font-size:14px">Gmail OAuth 2.0 is active in BUA Spaces. You can close this tab.</p><script>setTimeout(()=>window.close(),1600)</script></div></body></html>`,
          { status: 200, contentType: "text/html; charset=utf-8" },
        );
      }
      if (method === "POST" && subPath === "/gmail/app-password") {
        const body = yield* readJsonBody(request);
        const added = yield* Effect.sync(() => {
          try {
            return {
              status: 200,
              body: gtm.addGmailMailbox({
                email: String(body.email ?? ""),
                appPassword: String(body.appPassword ?? ""),
                ...(typeof body.displayName === "string" ? { displayName: body.displayName } : {}),
                ...(typeof body.dailyLimit === "number" ? { dailyLimit: body.dailyLimit } : {}),
              }),
            };
          } catch (err) {
            return {
              status: 400,
              body: { error: err instanceof Error ? err.message : String(err) },
            };
          }
        });
        return jsonResponse(added.body, added.status);
      }
      const gmailRemoveMatch = /^\/gmail\/accounts\/([^/]+)$/.exec(subPath);
      if (gmailRemoveMatch && method === "DELETE") {
        const removed = yield* Effect.sync(() => {
          try {
            return {
              status: 200,
              body: gtm.removeMailbox(decodeURIComponent(gmailRemoveMatch[1]!)),
            };
          } catch (err) {
            return {
              status: 404,
              body: { error: err instanceof Error ? err.message : String(err) },
            };
          }
        });
        return jsonResponse(removed.body, removed.status);
      }
      if (method === "GET" && subPath === "/emails") {
        const botIdParam = url.searchParams.get("botId")?.trim() || undefined;
        const dirParam = url.searchParams.get("direction")?.trim();
        const direction =
          dirParam === "outbound" || dirParam === "inbound" ? dirParam : ("all" as const);
        const limitRaw = Number(url.searchParams.get("limit") ?? "200");
        const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 200;
        return jsonResponse({
          messages: gtm.listMessages({
            ...(botIdParam ? { botId: botIdParam } : {}),
            direction,
            limit,
          }),
          accounts: gtm.listPublicMailboxes(),
        });
      }
      if (method === "POST" && subPath === "/emails/sync") {
        const synced = yield* Effect.promise(async () => {
          try {
            return { status: 200, body: await gtm.syncImapReplies() };
          } catch (err) {
            return {
              status: 500,
              body: { error: err instanceof Error ? err.message : String(err) },
            };
          }
        });
        return jsonResponse(synced.body, synced.status);
      }
      if (method === "GET" && subPath === "/leads/workspace") {
        return jsonResponse({ workspace: leads.ensureWorkspace() });
      }
      if (method === "PATCH" && subPath === "/leads/workspace") {
        const body = yield* readJsonBody(request);
        const workspace = yield* Effect.sync(() =>
          leads.updateWorkspaceMeta({
            ...(body.linkedEnvironmentId !== undefined
              ? {
                  linkedEnvironmentId:
                    typeof body.linkedEnvironmentId === "string" ? body.linkedEnvironmentId : null,
                }
              : {}),
            ...(body.linkedProjectId !== undefined
              ? {
                  linkedProjectId:
                    typeof body.linkedProjectId === "string" ? body.linkedProjectId : null,
                }
              : {}),
            ...(body.linkedThreadId !== undefined
              ? {
                  linkedThreadId:
                    typeof body.linkedThreadId === "string" ? body.linkedThreadId : null,
                }
              : {}),
          }),
        );
        return jsonResponse({ workspace });
      }
      if (method === "POST" && subPath === "/leads/tools/verify-email") {
        const body = yield* readJsonBody(request);
        const res = yield* Effect.promise(async () => {
          try {
            return {
              status: 200,
              body: await gtm.verifyEmail(String(body.email ?? ""), body.skipSmtp === true),
            };
          } catch (err) {
            return {
              status: 400,
              body: { error: err instanceof Error ? err.message : String(err) },
            };
          }
        });
        return jsonResponse(res.body, res.status);
      }
      if (method === "POST" && subPath === "/leads/tools/discover-emails") {
        const body = yield* readJsonBody(request);
        const res = yield* Effect.promise(async () => {
          try {
            return {
              status: 200,
              body: await gtm.discoverEmails(
                String(body.domain ?? ""),
                String(body.personName ?? ""),
              ),
            };
          } catch (err) {
            return {
              status: 400,
              body: { error: err instanceof Error ? err.message : String(err) },
            };
          }
        });
        return jsonResponse(res.body, res.status);
      }
      if (method === "POST" && subPath === "/leads/tools/scrape-phones") {
        const body = yield* readJsonBody(request);
        const domains = Array.isArray(body.domains)
          ? body.domains.map((d) => String(d ?? "")).filter(Boolean)
          : [];
        const res = yield* Effect.promise(async () => {
          try {
            return { status: 200, body: { phones: await leads.scrapePhones(domains) } };
          } catch (err) {
            return {
              status: 400,
              body: { error: err instanceof Error ? err.message : String(err) },
            };
          }
        });
        return jsonResponse(res.body, res.status);
      }
      if (method === "GET" && subPath === "/leads/tabs") {
        return jsonResponse({ tabs: leads.listTabs() });
      }
      if (method === "POST" && subPath === "/leads/tabs") {
        const body = yield* readJsonBody(request);
        const created = yield* Effect.sync(() =>
          leads.createTab(typeof body.title === "string" ? body.title : undefined),
        );
        return jsonResponse({ tab: created, tabs: leads.listTabs() }, 201);
      }
      const leadTabMatch = /^\/leads\/tabs\/([^/]+)(\/.*)?$/.exec(subPath);
      if (leadTabMatch) {
        const tabId = decodeURIComponent(leadTabMatch[1]!);
        const tabRest = leadTabMatch[2] ?? "";
        if (method === "PATCH" && tabRest === "") {
          const body = yield* readJsonBody(request);
          const patched = yield* Effect.sync(() => {
            try {
              let tab =
                typeof body.title === "string" && body.title.trim()
                  ? leads.renameTab(tabId, body.title)
                  : undefined;
              if (
                body.linkedEnvironmentId !== undefined ||
                body.linkedProjectId !== undefined ||
                body.linkedThreadId !== undefined
              ) {
                tab = leads.linkTabThread(tabId, {
                  ...(body.linkedEnvironmentId !== undefined
                    ? {
                        linkedEnvironmentId:
                          typeof body.linkedEnvironmentId === "string"
                            ? body.linkedEnvironmentId
                            : null,
                      }
                    : {}),
                  ...(body.linkedProjectId !== undefined
                    ? {
                        linkedProjectId:
                          typeof body.linkedProjectId === "string" ? body.linkedProjectId : null,
                      }
                    : {}),
                  ...(body.linkedThreadId !== undefined
                    ? {
                        linkedThreadId:
                          typeof body.linkedThreadId === "string" ? body.linkedThreadId : null,
                      }
                    : {}),
                });
              }
              if (!tab) throw new Error("Provide title or thread link fields.");
              return { status: 200, body: { tab } };
            } catch (err) {
              return {
                status: 400,
                body: { error: err instanceof Error ? err.message : String(err) },
              };
            }
          });
          return jsonResponse(patched.body, patched.status);
        }
        if (method === "DELETE" && tabRest === "") {
          const remaining = yield* Effect.sync(() => leads.deleteTab(tabId));
          return jsonResponse({ ok: true, tabs: remaining });
        }
        if (method === "POST" && tabRest === "/chat") {
          const body = yield* readJsonBody(request);
          const started = yield* Effect.sync(() => {
            try {
              return {
                status: 200,
                body: { tab: leads.submitChatPrompt(tabId, String(body.prompt ?? "")) },
              };
            } catch (err) {
              return {
                status: 400,
                body: { error: err instanceof Error ? err.message : String(err) },
              };
            }
          });
          return jsonResponse(started.body, started.status);
        }
        if (method === "POST" && tabRest === "/leads/bulk") {
          const body = yield* readJsonBody(request);
          const rawLeads = Array.isArray(body.leads)
            ? (body.leads as ReadonlyArray<Record<string, unknown>>)
            : [];
          const titleHint = typeof body.title === "string" ? body.title : undefined;
          const appended = yield* Effect.sync(() => {
            try {
              return { status: 200, body: leads.appendLeads(tabId, rawLeads, titleHint) };
            } catch (err) {
              return {
                status: 400,
                body: { error: err instanceof Error ? err.message : String(err) },
              };
            }
          });
          return jsonResponse(appended.body, appended.status);
        }
        if (method === "POST" && tabRest === "/progress") {
          const body = yield* readJsonBody(request);
          const statusVal =
            body.status === "idle" ||
            body.status === "running" ||
            body.status === "completed" ||
            body.status === "stopped" ||
            body.status === "error"
              ? body.status
              : undefined;
          const updated = yield* Effect.sync(() => {
            try {
              return {
                status: 200,
                body: {
                  tab: leads.updateJobProgress(tabId, {
                    ...(statusVal ? { status: statusVal } : {}),
                    ...(typeof body.targetCount === "number"
                      ? { targetCount: body.targetCount }
                      : {}),
                    ...(typeof body.phase === "string" ? { phase: body.phase } : {}),
                    ...(body.error !== undefined
                      ? { error: typeof body.error === "string" ? body.error : null }
                      : {}),
                  }),
                },
              };
            } catch (err) {
              return {
                status: 404,
                body: { error: err instanceof Error ? err.message : String(err) },
              };
            }
          });
          return jsonResponse(updated.body, updated.status);
        }
        if (method === "POST" && tabRest === "/stop") {
          const stopped = yield* Effect.sync(() => {
            try {
              return { status: 200, body: { tab: leads.stopJob(tabId) } };
            } catch (err) {
              return {
                status: 404,
                body: { error: err instanceof Error ? err.message : String(err) },
              };
            }
          });
          return jsonResponse(stopped.body, stopped.status);
        }
        const leadItemMatch = /^\/leads\/([^/]+)$/.exec(tabRest);
        if (method === "DELETE" && leadItemMatch) {
          const leadId = decodeURIComponent(leadItemMatch[1]!);
          const updated = yield* Effect.sync(() => {
            try {
              return { status: 200, body: { tab: leads.deleteLead(tabId, leadId) } };
            } catch (err) {
              return {
                status: 404,
                body: { error: err instanceof Error ? err.message : String(err) },
              };
            }
          });
          return jsonResponse(updated.body, updated.status);
        }
        if (method === "POST" && tabRest === "/share") {
          const body = yield* readJsonBody(request);
          const targetBotId = typeof body.botId === "string" ? body.botId.trim() : "";
          const targetBot = targetBotId ? yield* store.get(targetBotId) : null;
          if (!targetBot || !targetBot.workspacePath) {
            return jsonResponse({ error: "Select a valid bot to share leads with." }, 404);
          }
          const targetWorkspace = targetBot.workspacePath;
          const shared = yield* Effect.sync(() => {
            try {
              return {
                status: 200,
                body: leads.shareTabToBot(tabId, {
                  id: targetBot.id,
                  name: targetBot.name,
                  workspacePath: targetWorkspace,
                }),
              };
            } catch (err) {
              return {
                status: 400,
                body: { error: err instanceof Error ? err.message : String(err) },
              };
            }
          });
          return jsonResponse(shared.body, shared.status);
        }
      }
      if (method === "GET" && subPath === "/passwords/summary") {
        return jsonResponse(passwords.summary());
      }
      if (method === "POST" && subPath === "/passwords/import-csv") {
        const body = yield* readJsonBody(request);
        const imported = yield* Effect.sync(() => {
          try {
            return { status: 200, body: passwords.importCsv(String(body.csv ?? "")) };
          } catch (err) {
            return {
              status: 400,
              body: { error: err instanceof Error ? err.message : String(err) },
            };
          }
        });
        return jsonResponse(imported.body, imported.status);
      }
      if (method === "GET" && subPath === "/platforms") {
        const res = yield* agui.listPlatforms();
        return jsonResponse(
          res.data ?? { platforms: [], error: res.error },
          res.ok ? 200 : res.status,
        );
      }
      if (method === "POST" && subPath === "/platforms/wsm/launch-manager") {
        const res = yield* agui.launchWsmManager();
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }
      if (method === "GET" && subPath === "/devices") {
        const sessionParam = url.searchParams.get("session")?.trim() || undefined;
        const res = yield* agui.listDevices(sessionParam);
        return jsonResponse(
          res.data ?? { ok: false, devices: [], error: res.error },
          res.ok ? 200 : res.status,
        );
      }
      if (method === "POST" && subPath === "/devices/android/create-lightweight") {
        const body = yield* readJsonBody(request);
        const res = yield* agui.createLightweightAndroidAvd({
          ...(typeof body.name === "string" ? { name: body.name } : {}),
          ...(typeof body.ramMb === "number" ? { ramMb: body.ramMb } : {}),
        });
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }
      if (method === "POST" && subPath === "/devices/android/boot") {
        const body = yield* readJsonBody(request);
        const avdName =
          typeof body.avdName === "string" ? body.avdName : String(body.avd_name ?? "");
        const res = yield* agui.bootAndroidAvd(
          avdName,
          typeof body.ramMb === "number" ? body.ramMb : 1536,
        );
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }
      const androidMatch = subPath.match(/^\/devices\/android\/([^/]+)\/([a-z-]+)$/);
      if (androidMatch) {
        const serial = decodeURIComponent(androidMatch[1]!);
        const action = androidMatch[2]!;
        if (method === "GET" && action === "screenshot") {
          const rawWidth = Number(url.searchParams.get("max_width") ?? "480");
          const bytes = yield* agui.androidScreenshot(
            serial,
            Number.isFinite(rawWidth) && rawWidth > 0 ? rawWidth : 480,
          );
          if (!bytes) return jsonResponse({ error: "Android screenshot unavailable" }, 404);
          return HttpServerResponse.uint8Array(bytes, {
            contentType: "image/jpeg",
            headers: { "cache-control": "no-store, no-transform" },
          });
        }
        if (method === "GET" && action === "state") {
          const q = url.searchParams.get("query") ?? undefined;
          const res = yield* agui.androidState(serial, q);
          return jsonResponse(
            res.data ?? { ok: res.ok, error: res.error },
            res.ok ? 200 : res.status,
          );
        }
        if (method === "POST" && action === "stop") {
          const res = yield* agui.stopAndroidDevice(serial);
          return jsonResponse(
            res.data ?? { ok: res.ok, error: res.error },
            res.ok ? 200 : res.status,
          );
        }
        if (method === "POST" && action === "tap") {
          const body = yield* readJsonBody(request);
          const res = yield* agui.androidTap(serial, {
            ...(typeof body.ref === "string" ? { ref: body.ref } : {}),
            ...(typeof body.x === "number" ? { x: body.x } : {}),
            ...(typeof body.y === "number" ? { y: body.y } : {}),
          });
          return jsonResponse(
            res.data ?? { ok: res.ok, error: res.error },
            res.ok ? 200 : res.status,
          );
        }
        if (method === "POST" && action === "type") {
          const body = yield* readJsonBody(request);
          const res = yield* agui.androidType(
            serial,
            typeof body.text === "string" ? body.text : "",
            body.enter === true,
          );
          return jsonResponse(
            res.data ?? { ok: res.ok, error: res.error },
            res.ok ? 200 : res.status,
          );
        }
        if (method === "POST" && action === "key") {
          const body = yield* readJsonBody(request);
          const res = yield* agui.androidKey(
            serial,
            typeof body.key === "string" ? body.key : "home",
          );
          return jsonResponse(
            res.data ?? { ok: res.ok, error: res.error },
            res.ok ? 200 : res.status,
          );
        }
        if (method === "POST" && action === "open") {
          const body = yield* readJsonBody(request);
          const res = yield* agui.androidOpen(
            serial,
            typeof body.target === "string" ? body.target : String(body.app ?? body.url ?? ""),
          );
          return jsonResponse(
            res.data ?? { ok: res.ok, error: res.error },
            res.ok ? 200 : res.status,
          );
        }
      }
      const iosUsbMatch = subPath.match(/^\/devices\/ios-usb\/([^/]+)\/([a-z-]+)$/);
      if (iosUsbMatch) {
        const udid = decodeURIComponent(iosUsbMatch[1]!);
        const action = iosUsbMatch[2]!;
        if (method === "GET" && action === "screenshot") {
          const rawWidth = Number(url.searchParams.get("max_width") ?? "480");
          const bytes = yield* agui.iosUsbScreenshot(
            udid,
            Number.isFinite(rawWidth) && rawWidth > 0 ? rawWidth : 480,
          );
          if (!bytes) return jsonResponse({ error: "USB iPhone screenshot unavailable" }, 404);
          return HttpServerResponse.uint8Array(bytes, {
            contentType: "image/jpeg",
            headers: { "cache-control": "no-store, no-transform" },
          });
        }
        if (method === "POST" && action === "open") {
          const body = yield* readJsonBody(request);
          const res = yield* agui.iosUsbOpen(
            udid,
            typeof body.bundleId === "string"
              ? body.bundleId
              : String(body.bundle_id ?? body.app ?? ""),
          );
          return jsonResponse(
            res.data ?? { ok: res.ok, error: res.error },
            res.ok ? 200 : res.status,
          );
        }
      }
      if (method === "GET" && subPath === "/agui/guis") {
        return jsonResponse(yield* agui.listGuis());
      }
      if (method === "GET" && subPath === "/agui/events") {
        const upstream = yield* httpClient
          .execute(HttpClientRequest.get(`${agui.baseUrl}/api/events`))
          .pipe(Effect.orElseSucceed(() => null));
        if (!upstream || upstream.status < 200 || upstream.status >= 300) {
          return HttpServerResponse.text(": agui offline\n\n", {
            status: 200,
            contentType: "text/event-stream",
            headers: { "cache-control": "no-cache", "x-accel-buffering": "no" },
          });
        }
        return HttpServerResponse.stream(upstream.stream, {
          status: 200,
          contentType: "text/event-stream",
          headers: {
            "cache-control": "no-cache",
            connection: "keep-alive",
            "x-accel-buffering": "no",
          },
        });
      }

      if (method === "GET" && subPath === "/bots") {
        const bots = yield* store.list();
        const guisRes = bots.some((bot) => bot.desktop.osPlatform !== "windows-native")
          ? yield* agui.listGuis()
          : { ok: false, guis: [], resources: undefined };
        const guiByName = new Map(guisRes.guis.map((g) => [g.name, g]));
        return jsonResponse({
          bots: bots.map((bot) => ({
            ...bot,
            liveDesktop:
              bot.desktop.osPlatform === "windows-native"
                ? windows.current(bot)
                : (guiByName.get(bot.desktop.sessionName) ?? null),
          })),
          aguiReachable: guisRes.ok,
          resources: guisRes.resources ?? null,
        });
      }

      if (method === "POST" && subPath === "/bots") {
        const body = yield* readJsonBody(request);
        const name = typeof body.name === "string" ? body.name : "New Bot";
        const created = yield* store.create({
          name,
          ...(typeof body.role === "string" ? { role: body.role } : {}),
          ...(typeof body.instructions === "string" ? { instructions: body.instructions } : {}),
          avatar:
            typeof body.avatar === "object" && body.avatar !== null
              ? (body.avatar as Partial<BotAvatarConfig>)
              : {},
          ...(typeof body.desktop === "object" && body.desktop !== null
            ? { desktop: body.desktop as Partial<BotDesktopConfig> }
            : {}),
        });
        if (created.desktop.osPlatform === "windows-native") {
          if (created.desktop.autoStart)
            yield* Effect.promise(() => windows.run(created, { op: "start" }));
          return jsonResponse({ bot: { ...created, liveDesktop: windows.current(created) } }, 201);
        }
        if (created.desktop.autoStart) {
          yield* agui.spawnGui({
            name: created.desktop.sessionName,
            agentId: created.id,
            width: created.desktop.width,
            height: created.desktop.height,
            url: created.desktop.defaultUrl,
            browser: created.desktop.browser,
            lite: created.desktop.lite,
          });
        }
        const liveDesktop = yield* agui.getGui(created.desktop.sessionName);
        return jsonResponse({ bot: { ...created, liveDesktop } }, 201);
      }

      const botMatch = /^\/bots\/([^/]+)(\/.*)?$/.exec(subPath);
      if (!botMatch) {
        return jsonResponse({ error: "Not Found" }, 404);
      }
      const botId = decodeURIComponent(botMatch[1]!);
      const rest = botMatch[2] ?? "";
      const bot = yield* store.get(botId);
      if (!bot) {
        return jsonResponse({ error: `Bot '${botId}' not found` }, 404);
      }

      const native = bot.desktop.osPlatform === "windows-native";
      const host = (command: unknown) => Effect.promise(() => windows.run(bot, command));
      if (native && rest.startsWith("/desktop/") && method === "POST") {
        if (rest === "/desktop/input") {
          const body = yield* readJsonBody(request);
          if (
            typeof body.op !== "string" ||
            ![
              "open",
              "navigate",
              "switch",
              "click",
              "scroll",
              "type",
              "key",
              "back",
              "forward",
              "reload",
              "close",
              "files",
              "upload",
            ].includes(body.op)
          )
            return jsonResponse({ error: "Unknown browser input" }, 400);
          const result = yield* Effect.promise(() => windows.run(bot, body, true));
          return jsonResponse(result, result.error ? 409 : 200);
        }
        const op =
          rest === "/desktop/start"
            ? "start"
            : rest === "/desktop/stop"
              ? "stop"
              : rest === "/desktop/need-human"
                ? "pause"
                : rest === "/desktop/resume"
                  ? "resume"
                  : rest === "/desktop/preview"
                    ? "shot"
                    : null;
        if (!op) return jsonResponse({ error: "Use the Windows workspace commands." }, 400);
        const reply =
          op === "shot"
            ? yield* Effect.promise(() => windows.run(bot, { op }, true))
            : yield* host({ op });
        if (reply.error) return jsonResponse(reply, 409);
        return jsonResponse(op === "shot" ? reply : { ok: true, desktop: windows.current(bot) });
      }
      if (native && method === "GET") {
        const desktop = windows.current(bot);
        if (rest === "/desktop")
          return jsonResponse({
            desktop,
            running: !!desktop,
            sessionName: bot.desktop.sessionName,
          });
        if (!rest) return jsonResponse({ bot: { ...bot, liveDesktop: desktop } });
        if (rest.startsWith("/desktop/"))
          return jsonResponse({ error: "Use authenticated Windows preview." }, 404);
      }
      if (rest === "/browser/agent" && method === "POST") {
        if (!store.canDrive(botId, request.headers["x-bot-access"]))
          return jsonResponse({ error: "Invalid workspace" }, 403);
        const { name, params, observe } = yield* readJsonBody(request);
        if (typeof name !== "string") return jsonResponse({ error: "Missing tool" }, 400);
        if (name === "recall") {
          return jsonResponse(
            yield* connections
              .recall(bot, params)
              .pipe(Effect.orElseSucceed(() => ({ error: "Unable to read this bot's chat." }))),
          );
        }
        if (native) {
          if (windows.current(bot)?.human_needed)
            return jsonResponse({ error: "User has control" }, 409);
          if (name === "start" || name === "stop") return jsonResponse(yield* host({ op: name }));
          if (name === "windows") {
            if (
              !params ||
              typeof params !== "object" ||
              !("op" in params) ||
              typeof params.op !== "string" ||
              ![
                "shot",
                "list",
                "open",
                "switch",
                "click",
                "scroll",
                "type",
                "key",
                "files",
                "upload",
                "close",
                "navigate",
                "back",
                "forward",
                "reload",
              ].includes(params.op)
            )
              return jsonResponse({ error: "Unknown Windows action" }, 400);
            return jsonResponse(yield* host(params));
          }
          if (name === "snapshot")
            return jsonResponse(
              yield* host({
                op: "shot",
                height:
                  params && typeof params === "object" && "height" in params ? params.height : 480,
              }),
            );
        }
        if (name === "snapshot") {
          const height =
            params && typeof params === "object" && "height" in params && params.height === 720
              ? 720
              : 480;
          if (connections.status(botId).personal) {
            return jsonResponse(
              yield* connections.call(bot, agui, { op: "preview", args: { params: { height } } }),
            );
          }
          const session = yield* agui.getGui(bot.desktop.sessionName);
          if (!session) return jsonResponse({ error: "Start the mini-desktop first." }, 404);
          if (session.human_needed || (session.lease?.agent_id && session.lease.agent_id !== botId))
            return jsonResponse(
              { error: "Desktop unavailable during handoff or another lease." },
              409,
            );
          const width = Math.max(
            1,
            Math.min(
              1280,
              Math.floor(
                (height * (session.width || bot.desktop.width)) /
                  (session.height || bot.desktop.height),
              ),
            ),
          );
          const bytes = yield* agui.screenshot(bot.desktop.sessionName, width, "jpeg");
          if (!bytes) return jsonResponse({ error: "No desktop frame available." }, 503);
          return jsonResponse({
            value: { frame: "data:image/jpeg;base64," + Buffer.from(bytes).toString("base64") },
          });
        }
        if (name === "files") {
          const folder =
            params && typeof params === "object" && "folder" in params
              ? String(params.folder ?? "downloads")
              : "downloads";
          const kind =
            params && typeof params === "object" && "kind" in params
              ? String(params.kind ?? "all")
              : "all";
          const reply = yield* Effect.promise(async () => {
            try {
              return { value: await browserFiles(bot.workspacePath, folder, kind) };
            } catch (err) {
              return { error: err instanceof Error ? err.message : String(err) };
            }
          });
          return jsonResponse(reply);
        }
        if (name === "upload") {
          const filePath =
            params && typeof params === "object" && "path" in params
              ? String(params.path ?? "")
              : "";
          const selector =
            params && typeof params === "object" && "selector" in params && params.selector
              ? String(params.selector)
              : undefined;
          if (!filePath.trim()) {
            return jsonResponse({ error: "Provide a file path to upload." }, 400);
          }
          const uploaded = yield* agui.browserUpload(
            bot.desktop.sessionName,
            filePath,
            selector,
            bot.id,
          );
          return jsonResponse(
            uploaded.ok ? { value: uploaded.data ?? { ok: true } } : { error: uploaded.error },
          );
        }
        if (name === "gtm") {
          const args =
            params && typeof params === "object" ? (params as Record<string, unknown>) : {};
          const op = String(args.op ?? "");
          const reply = yield* Effect.promise(async () => {
            try {
              if (op === "accounts") return { value: { accounts: gtm.listPublicMailboxes() } };
              if (op === "add_gmail") {
                return {
                  value: gtm.addGmailMailbox({
                    email: String(args.email ?? ""),
                    appPassword: String(args.appPassword ?? ""),
                    ...(args.displayName !== undefined
                      ? { displayName: String(args.displayName) }
                      : {}),
                    ...(typeof args.dailyLimit === "number" ? { dailyLimit: args.dailyLimit } : {}),
                  }),
                };
              }
              if (op === "remove_gmail") {
                return { value: gtm.removeMailbox(String(args.email ?? "")) };
              }
              if (op === "history") {
                return { value: { history: gtm.listHistory(Number(args.limit ?? 20)) } };
              }
              if (op === "send_email") {
                return {
                  value: await gtm.sendEmail({
                    toEmail: String(args.toEmail ?? ""),
                    subject: String(args.subject ?? ""),
                    body: String(args.body ?? ""),
                    botId: bot.id,
                    botName: bot.name,
                    ...(args.fromEmail ? { fromEmail: String(args.fromEmail) } : {}),
                    ...(args.inReplyTo ? { inReplyTo: String(args.inReplyTo) } : {}),
                    ...(args.dryRun === true ? { dryRun: true } : {}),
                    ...(args.allowRisky === true ? { allowRisky: true } : {}),
                  }),
                };
              }
              if (op === "find_leads") {
                return {
                  value: await gtm.findLeads({
                    industry: String(args.industry ?? ""),
                    ...(args.region ? { region: String(args.region) } : {}),
                    ...(typeof args.limit === "number" ? { limit: args.limit } : {}),
                    ...(args.verify === false ? { verify: false } : {}),
                    ...(args.freeMode === true ? { freeMode: true } : {}),
                  }),
                };
              }
              if (op === "verify_email") {
                return {
                  value: await gtm.verifyEmail(String(args.email ?? ""), args.skipSmtp === true),
                };
              }
              if (op === "discover_emails") {
                return {
                  value: await gtm.discoverEmails(
                    String(args.domain ?? ""),
                    String(args.personName ?? ""),
                  ),
                };
              }
              if (op === "audit_domain") {
                return { value: await gtm.auditDomain(String(args.domain ?? "")) };
              }
              return { error: `Unknown GTM operation: ${op}` };
            } catch (err) {
              return { error: err instanceof Error ? err.message : String(err) };
            }
          });
          return jsonResponse(reply);
        }
        if (name === "start" || name === "stop") {
          const requestedMode =
            params && typeof params === "object" && "mode" in params
              ? String(params.mode ?? "").toLowerCase()
              : "";
          if (name === "start" && (requestedMode === "browser" || requestedMode === "desktop")) {
            const targetOs = requestedMode === "browser" ? "windows-native" : "linux";
            if ((bot.desktop.osPlatform ?? "linux") !== targetOs) {
              if (targetOs === "windows-native") {
                yield* agui.stopGui(bot.desktop.sessionName);
              } else {
                yield* host({ op: "stop" });
              }
              const updated = yield* store.update(bot.id, {
                desktop: { ...bot.desktop, osPlatform: targetOs },
              });
              const activeBot = updated ?? {
                ...bot,
                desktop: { ...bot.desktop, osPlatform: targetOs },
              };
              if (targetOs === "windows-native") {
                return jsonResponse(
                  yield* Effect.promise(() => windows.run(activeBot, { op: "start" })),
                );
              }
              const spawned = yield* agui.spawnGui({
                name: activeBot.desktop.sessionName,
                width: activeBot.desktop.width,
                height: activeBot.desktop.height,
                browser: activeBot.desktop.browser,
                lite: activeBot.desktop.lite,
                url: activeBot.desktop.defaultUrl,
                agentId: activeBot.id,
              });
              return jsonResponse(
                spawned.ok ? { value: "Started desktop" } : { error: spawned.error },
              );
            }
          }
          if (native) {
            return jsonResponse(yield* host({ op: name }));
          }
          const current = yield* agui.getGui(bot.desktop.sessionName);
          if (current?.lease?.agent_id && current.lease.agent_id !== bot.id)
            return jsonResponse({ error: "This desktop has another active lease." }, 409);
          if (name === "stop") {
            if (!current) return jsonResponse({ value: "Already stopped" });
            const result = yield* agui.stopGui(bot.desktop.sessionName);
            return jsonResponse(result.ok ? { value: "Stopped" } : { error: result.error });
          }
          if (current) return jsonResponse({ value: "Already running" });
          const result = yield* agui.spawnGui({
            name: bot.desktop.sessionName,
            width: bot.desktop.width,
            height: bot.desktop.height,
            browser: bot.desktop.browser,
            lite: bot.desktop.lite,
            url: bot.desktop.defaultUrl,
            agentId: bot.id,
          });
          return jsonResponse(result.ok ? { value: "Started" } : { error: result.error });
        }
        const call =
          name === "workflow"
            ? { op: "workflow", args: { name: "read" } }
            : name === "catalog"
              ? { op: "catalog" }
              : { op: "tool", args: { name, params, observe: observe === true } };
        const reply = native ? yield* host(call) : yield* connections.call(bot, agui, call);
        if (native && name === "catalog" && Array.isArray(reply.value))
          return jsonResponse({ value: [windowsTool, ...reply.value] });
        // Direct scripts sometimes expect an MCP envelope. Keep the legacy value for installed helpers.
        return jsonResponse(
          call.op === "tool" && Array.isArray(reply.value) && observe === undefined
            ? { ...reply, content: reply.value }
            : reply,
        );
      }
      if (rest === "/connections" && method === "POST") {
        const body = yield* readJsonBody(request);
        const action = body.action;
        if (native && (action === "pair" || action === "preview"))
          return jsonResponse({ error: "The bot uses its own browser." }, 409);
        if (action === "pair") return jsonResponse({ code: yield* connections.pair(botId) });
        if (action === "disconnect") yield* connections.disconnect(botId);
        if (action === "whatsapp") {
          if (
            typeof body.key !== "string" ||
            !(yield* connections.connectPhone(bot, body.key.trim()))
          )
            return jsonResponse({ error: "Open bot chat and use a unique agent key." }, 400);
        }
        if (action === "unlink") connections.unlink(botId);
        if (action === "preview" && connections.status(botId).personal)
          return jsonResponse(yield* connections.call(bot, agui, { op: "preview" }));
        if (action === "workflow") {
          const name = String(body.name);
          if (!["read", "start", "mark", "frame", "stop", "cancel", "delete"].includes(name))
            return jsonResponse({ error: "Invalid action" }, 400);
          const args = {
            name,
            params: {
              goal: body.goal,
              reason: body.reason,
              excerpts: body.excerpts === true,
              includeFrames: name === "read" || name === "stop" || name === "cancel",
            },
          };
          return jsonResponse(
            native
              ? yield* host({ op: "workflow", args })
              : yield* connections.call(bot, agui, { op: "workflow", args }),
          );
        }
        if (action === "run") {
          const result = native
            ? yield* host({ op: "workflow", args: { name: "read" } })
            : yield* connections.call(bot, agui, {
                op: "workflow",
                args: { name: "read" },
              });
          const value = result.value as { example?: string } | undefined;
          if (!value?.example) return jsonResponse({ error: "Save a workflow first." }, 400);
          const answer = yield* connections
            .ask(bot, value.example)
            .pipe(Effect.orElseSucceed(() => "Could not start this bot. Check its chat."));
          return jsonResponse({ answer });
        }
        return jsonResponse({
          ...connections.status(botId),
          ...(native ? { personal: false } : {}),
        });
      }

      if (rest === "" && method === "GET") {
        const liveDesktop = yield* agui.getGui(bot.desktop.sessionName);
        return jsonResponse({ bot: { ...bot, liveDesktop } });
      }

      if (
        (rest === "" && (method === "PATCH" || method === "PUT")) ||
        (rest === "/update" && method === "POST")
      ) {
        const body = yield* readJsonBody(request);
        const updated = yield* store.update(botId, body as Parameters<typeof store.update>[1]);
        if (native && updated?.desktop.osPlatform !== "windows-native") yield* host({ op: "stop" });
        const liveDesktop =
          updated?.desktop.osPlatform === "windows-native"
            ? windows.current(updated)
            : updated
              ? yield* agui.getGui(updated.desktop.sessionName)
              : null;
        return jsonResponse({ bot: updated ? { ...updated, liveDesktop } : null });
      }

      if ((rest === "" && method === "DELETE") || (rest === "/delete" && method === "POST")) {
        if (native) yield* host({ op: "stop" });
        else yield* agui.stopGui(bot.desktop.sessionName);
        connections.unlink(botId);
        yield* connections.disconnect(botId);
        yield* store.remove(botId);
        return jsonResponse({ ok: true, id: botId });
      }

      if (rest === "/messages" && method === "POST") {
        if (native) return jsonResponse({ error: "Use the Windows workspace in bot chat." }, 400);
        const body = yield* readJsonBody(request);
        const content = typeof body.content === "string" ? body.content.trim() : "";
        if (!content) {
          return jsonResponse({ error: "Message content is required" }, 400);
        }
        yield* store.update(botId, { status: "working" });
        yield* store.appendMessage(botId, { role: "user", content });
        const result = yield* runBotSlashCommand({ bot, text: content, agui });
        const updated = yield* store.appendMessage(botId, {
          role: "bot",
          content: result.reply,
          ...(result.output ? { output: result.output } : {}),
          ...(result.screenshotUrl ? { screenshotUrl: result.screenshotUrl } : {}),
        });
        const finalBot = yield* store.update(botId, { status: "idle" });
        const liveDesktop = yield* agui.getGui(bot.desktop.sessionName);
        return jsonResponse({ bot: { ...(finalBot ?? updated ?? bot), liveDesktop } });
      }

      if (rest === "/desktop" && method === "GET") {
        let liveDesktop = yield* agui.getGui(bot.desktop.sessionName);
        if (liveDesktop?.lease?.agent_id === bot.id) {
          yield* agui.releaseGui(bot.desktop.sessionName);
          liveDesktop = (yield* agui.getGui(bot.desktop.sessionName)) ?? liveDesktop;
        }
        return jsonResponse({
          running: liveDesktop !== null,
          sessionName: bot.desktop.sessionName,
          desktop: liveDesktop,
        });
      }

      if (rest === "/desktop/start" && method === "POST") {
        const body = yield* readJsonBody(request);
        const osPlatform =
          typeof body.osPlatform === "string"
            ? body.osPlatform
            : (bot.desktop.osPlatform ?? "linux");
        let existing = yield* agui.getGui(bot.desktop.sessionName);
        if (existing) {
          const existingOs = existing.os_platform ?? "linux";
          if (existingOs === osPlatform) {
            if (existing.lease?.agent_id === bot.id) {
              yield* agui.releaseGui(bot.desktop.sessionName);
              existing = (yield* agui.getGui(bot.desktop.sessionName)) ?? existing;
            }
            return jsonResponse({ ok: true, desktop: existing });
          }
          // Stop the old session when the bot switched OS platforms (e.g. linux -> macos-wsm).
          yield* agui.stopGui(bot.desktop.sessionName);
        }
        const sshHost = typeof body.sshHost === "string" ? body.sshHost : bot.desktop.sshHost;
        const sshPort = typeof body.sshPort === "number" ? body.sshPort : bot.desktop.sshPort;
        const sshUser = typeof body.sshUser === "string" ? body.sshUser : bot.desktop.sshUser;
        const sshKey = typeof body.sshKey === "string" ? body.sshKey : bot.desktop.sshKey;
        const spawned = yield* agui.spawnGui({
          name: bot.desktop.sessionName,
          agentId: bot.id,
          osPlatform,
          ...(sshHost ? { sshHost } : {}),
          ...(sshPort !== undefined ? { sshPort } : {}),
          ...(sshUser ? { sshUser } : {}),
          ...(sshKey ? { sshKey } : {}),
          width: typeof body.width === "number" ? body.width : bot.desktop.width,
          height: typeof body.height === "number" ? body.height : bot.desktop.height,
          url: typeof body.url === "string" ? body.url : bot.desktop.defaultUrl,
          browser: bot.desktop.browser,
          lite: typeof body.lite === "boolean" ? body.lite : bot.desktop.lite,
        });
        if (!spawned.ok) {
          return jsonResponse({ ok: false, error: spawned.error }, spawned.status);
        }
        const actualOs = spawned.data?.gui?.os_platform ?? "linux";
        if (actualOs !== osPlatform) {
          // Outdated agui-daemon silently ignored os_platform and booted Linux instead.
          yield* agui.stopGui(bot.desktop.sessionName);
          return jsonResponse(
            {
              ok: false,
              error: `The running agui-daemon does not support ${osPlatform} yet (it booted ${actualOs} instead). Restart agui-daemon to enable macOS/WSM support.`,
            },
            503,
          );
        }
        return jsonResponse({
          ok: true,
          desktop: spawned.data?.gui ?? null,
          warning: spawned.data?.resource_warning ?? null,
        });
      }

      if (rest === "/desktop/stop" && method === "POST") {
        const res = yield* agui.stopGui(bot.desktop.sessionName);
        return jsonResponse({ ok: res.ok, error: res.error }, res.ok ? 200 : res.status);
      }

      if (rest === "/desktop/simulators" && method === "GET") {
        const res = yield* agui.listSimulators(bot.desktop.sessionName);
        return jsonResponse(
          res.data ?? { ok: res.ok, devices: [], error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      if (rest === "/desktop/simulators/boot" && method === "POST") {
        const body = yield* readJsonBody(request);
        const device = typeof body.device === "string" ? body.device : "";
        const res = yield* agui.bootSimulator(bot.desktop.sessionName, device);
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      const simShotMatch = rest.match(/^\/desktop\/simulators\/([^/]+)\/screenshot$/);
      if (simShotMatch && method === "GET") {
        const udid = decodeURIComponent(simShotMatch[1]!);
        const rawWidth = Number(url.searchParams.get("max_width") ?? "480");
        const bytes = yield* agui.iosSimulatorScreenshot(
          bot.desktop.sessionName,
          udid,
          Number.isFinite(rawWidth) && rawWidth > 0 ? rawWidth : 480,
        );
        if (!bytes) return jsonResponse({ error: "iOS Simulator screenshot unavailable" }, 404);
        return HttpServerResponse.uint8Array(bytes, {
          contentType: "image/jpeg",
          headers: { "cache-control": "no-store, no-transform" },
        });
      }

      if (rest === "/desktop/open" && method === "POST") {
        const body = yield* readJsonBody(request);
        const res = yield* agui.openInGui(bot.desktop.sessionName, {
          ...(typeof body.url === "string" ? { url: body.url } : {}),
          ...(typeof body.app === "string" ? { app: body.app } : {}),
          ...(typeof body.command === "string" ? { command: body.command } : {}),
          agentId: bot.id,
        });
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      if (rest === "/desktop/exec" && method === "POST") {
        const body = yield* readJsonBody(request);
        const command = typeof body.command === "string" ? body.command : "";
        const res = yield* agui.execInGui(bot.desktop.sessionName, {
          command,
          agentId: bot.id,
        });
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      if (rest === "/desktop/click" && method === "POST") {
        const body = yield* readJsonBody(request);
        const elementToken =
          typeof body.elementToken === "string"
            ? body.elementToken
            : typeof body.element_token === "string"
              ? body.element_token
              : undefined;
        const res = yield* agui.clickInGui(bot.desktop.sessionName, {
          ...(elementToken ? { elementToken } : { x: Number(body.x ?? 0), y: Number(body.y ?? 0) }),
          ...(typeof body.pid === "number" ? { pid: body.pid } : {}),
          ...(typeof body.button === "string" ? { button: body.button } : {}),
          ...(typeof body.clicks === "number" ? { clicks: body.clicks } : {}),
          agentId: bot.id,
        });
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      if (rest === "/desktop/set-value" && method === "POST") {
        const body = yield* readJsonBody(request);
        const elementToken =
          typeof body.elementToken === "string"
            ? body.elementToken
            : typeof body.element_token === "string"
              ? body.element_token
              : "";
        const res = yield* agui.setValueInGui(bot.desktop.sessionName, {
          elementToken,
          value: typeof body.value === "string" ? body.value : "",
          ...(typeof body.pid === "number" ? { pid: body.pid } : {}),
        });
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      if (rest === "/desktop/verify" && method === "POST") {
        const body = yield* readJsonBody(request);
        const expect = Array.isArray(body.expect)
          ? (body.expect as ReadonlyArray<Record<string, unknown>>)
          : [];
        const res = yield* agui.verifyInGui(bot.desktop.sessionName, {
          expect,
          ...(typeof body.pid === "number" ? { pid: body.pid } : {}),
          ...(typeof body.windowId === "number" ? { windowId: body.windowId } : {}),
        });
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      if (rest === "/desktop/parse" && method === "GET") {
        const res = yield* agui.parseScreen(bot.desktop.sessionName);
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      if (rest === "/desktop/browser/state" && method === "GET") {
        const query = url.searchParams.get("query") ?? undefined;
        const maxRefsRaw = url.searchParams.get("max_refs");
        const maxRefs = maxRefsRaw ? Number(maxRefsRaw) : undefined;
        const res = yield* agui.browserState(bot.desktop.sessionName, {
          ...(query ? { query } : {}),
          ...(typeof maxRefs === "number" && Number.isFinite(maxRefs) ? { maxRefs } : {}),
        });
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      if (rest === "/desktop/browser/click" && method === "POST") {
        const body = yield* readJsonBody(request);
        const route = body.inputRoute ?? body.input_route ?? "trusted";
        if (route !== "trusted" && route !== "dom_event") {
          return jsonResponse({ error: "Unknown browser click route." }, 400);
        }
        const res = yield* agui.browserClick(
          bot.desktop.sessionName,
          typeof body.ref === "string" ? body.ref : "",
          route,
          bot.id,
        );
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      if (rest === "/desktop/browser/type" && method === "POST") {
        const body = yield* readJsonBody(request);
        const res = yield* agui.browserType(bot.desktop.sessionName, {
          ref: typeof body.ref === "string" ? body.ref : "",
          text: typeof body.text === "string" ? body.text : "",
          replace: Boolean(body.replace),
          enter: Boolean(body.enter),
        });
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      if (rest === "/desktop/browser/navigate" && method === "POST") {
        const body = yield* readJsonBody(request);
        const res = yield* agui.browserNavigate(
          bot.desktop.sessionName,
          typeof body.url === "string" ? body.url : "",
        );
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      if (rest === "/desktop/type" && method === "POST") {
        const body = yield* readJsonBody(request);
        const res = yield* agui.typeInGui(bot.desktop.sessionName, {
          text: typeof body.text === "string" ? body.text : "",
          enter: Boolean(body.enter),
          agentId: bot.id,
        });
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      if (rest === "/desktop/key" && method === "POST") {
        const body = yield* readJsonBody(request);
        const res = yield* agui.pressKeyInGui(bot.desktop.sessionName, {
          keys: typeof body.keys === "string" ? body.keys : "Return",
          agentId: bot.id,
        });
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      if (rest === "/desktop/window" && method === "POST") {
        const body = yield* readJsonBody(request);
        const res = yield* agui.windowAction(bot.desktop.sessionName, {
          action: typeof body.action === "string" ? body.action : "maximize",
          agentId: bot.id,
        });
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      if (rest === "/desktop/need-human" && method === "POST") {
        const body = yield* readJsonBody(request);
        const reason =
          typeof body.reason === "string" ? body.reason : "Human control requested from BUA Spaces";
        const res = yield* agui.needHuman(bot.desktop.sessionName, reason);
        if (res.ok) yield* store.update(botId, { status: "waiting" });
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      if (rest === "/desktop/resume" && method === "POST") {
        const res = yield* agui.resumeHuman(bot.desktop.sessionName);
        if (res.ok) yield* store.update(botId, { status: "idle" });
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      if (rest === "/desktop/sync-back" && method === "POST") {
        const res = yield* agui.syncBack(bot.desktop.sessionName);
        return jsonResponse(
          res.data ?? { ok: res.ok, error: res.error },
          res.ok ? 200 : res.status,
        );
      }

      if (rest === "/desktop/screenshot" && method === "GET") {
        const rawWidth = Number(url.searchParams.get("max_width") ?? "960");
        const maxWidth = Number.isFinite(rawWidth) && rawWidth > 0 ? rawWidth : 960;
        const png = yield* agui.screenshot(bot.desktop.sessionName, maxWidth);
        if (!png) {
          return jsonResponse({ error: "Screenshot unavailable" }, 404);
        }
        return HttpServerResponse.uint8Array(png, {
          contentType: "image/png",
          headers: { "cache-control": "no-store, no-transform" },
        });
      }

      return jsonResponse({ error: "Not Found" }, 404);
    });

    return HttpRouter.add("*", `${BUABOT_ROUTE_PREFIX}/*`, handler);
  }),
).pipe(Layer.provide(NodeServices.layer));
