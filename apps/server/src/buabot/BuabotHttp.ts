import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import * as ServerConfig from "../config.ts";
import { requestUrl } from "../requestUrl.ts";
import { AguiBridge } from "./AguiBridge.ts";
import { BuabotStore, type BotAvatarConfig, type BotDesktopConfig, type BotRecord } from "./BuabotStore.ts";

export const BUABOT_ROUTE_PREFIX = "/api/buabot";

function jsonResponse(body: unknown, status = 200) {
  return HttpServerResponse.text(JSON.stringify(body), {
    status,
    contentType: "application/json",
    headers: { "cache-control": "no-store" },
  });
}

async function readJsonBody(
  request: HttpServerRequest.HttpServerRequest,
): Promise<Record<string, unknown>> {
  const raw = await Effect.runPromise(
    request.text.pipe(Effect.catch(() => Effect.succeed(""))),
  );
  if (!raw.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function runBotSlashCommand(input: {
  readonly bot: BotRecord;
  readonly text: string;
  readonly agui: AguiBridge;
}): Promise<{ readonly reply: string; readonly output?: string; readonly screenshotUrl?: string }> {
  const trimmed = input.text.trim();
  const session = input.bot.desktop.sessionName;

  const ensureRunning = async () => {
    const existing = await input.agui.getGui(session);
    if (existing) return existing;
    const spawned = await input.agui.spawnGui({
      name: session,
      agentId: input.bot.id,
      width: input.bot.desktop.width,
      height: input.bot.desktop.height,
      url: input.bot.desktop.defaultUrl,
      browser: input.bot.desktop.browser,
      lite: input.bot.desktop.lite,
    });
    if (!spawned.ok || !spawned.data?.gui) {
      throw new Error(spawned.error ?? "Failed to spawn mini-desktop");
    }
    return spawned.data.gui;
  };

  if (trimmed === "/help") {
    return {
      reply: [
        "Available mini-desktop commands:",
        "- `/start` — Boot my isolated Linux mini-desktop",
        "- `/stop` — Stop my mini-desktop",
        "- `/open <url>` — Open a URL in my Chrome browser",
        "- `/app <chrome|terminal|files|notes|calculator>` — Launch a desktop app",
        "- `/exec <command>` — Run a shell command inside my X11 desktop",
        "- `/type <text>` — Type text into the focused window",
        "- `/key <combo>` — Press a key or shortcut (e.g. `Return`, `ctrl+l`)",
        "- `/click <x> <y>` — Click coordinates on my screen",
        "- `/tile <left|right|maximize|tile-2>` — Tile windows Hyprland-style",
        "- `/shot` — Capture a fresh screenshot right into chat",
      ].join("\n"),
    };
  }

  if (trimmed === "/start") {
    const gui = await ensureRunning();
    return {
      reply: `Mini-desktop **${gui.name}** is running on display \`${gui.display ?? "ready"}\` (${gui.width ?? 1280}×${gui.height ?? 800}). Live preview is active on the right!`,
    };
  }

  if (trimmed === "/stop") {
    const res = await input.agui.stopGui(session);
    return {
      reply: res.ok
        ? `Stopped mini-desktop **${session}**.`
        : `Could not stop mini-desktop: ${res.error ?? "not running"}`,
    };
  }

  if (trimmed.startsWith("/open ")) {
    const url = trimmed.slice(6).trim();
    const normalizedUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    await ensureRunning();
    const res = await input.agui.openInGui(session, { url: normalizedUrl, agentId: input.bot.id });
    if (!res.ok) return { reply: `Failed to open ${normalizedUrl}: ${res.error}` };
    return {
      reply: `Opened **${normalizedUrl}** inside my mini-desktop.`,
      screenshotUrl: `/api/buabot/bots/${encodeURIComponent(input.bot.id)}/desktop/screenshot?ts=${Date.now()}`,
    };
  }

  if (trimmed.startsWith("/app ")) {
    const app = trimmed.slice(5).trim();
    await ensureRunning();
    const res = await input.agui.openInGui(session, { app, agentId: input.bot.id });
    if (!res.ok) return { reply: `Failed to launch ${app}: ${res.error}` };
    return {
      reply: `Launched **${app}** in my mini-desktop.`,
      screenshotUrl: `/api/buabot/bots/${encodeURIComponent(input.bot.id)}/desktop/screenshot?ts=${Date.now()}`,
    };
  }

  if (trimmed.startsWith("/exec ")) {
    const command = trimmed.slice(6).trim();
    await ensureRunning();
    const res = await input.agui.execInGui(session, { command, agentId: input.bot.id });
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
    await ensureRunning();
    const res = await input.agui.typeInGui(session, {
      text: textToType,
      enter: true,
      agentId: input.bot.id,
    });
    if (!res.ok) return { reply: `Typing failed: ${res.error}` };
    return {
      reply: `Typed \`${textToType}\` into the focused window.`,
      screenshotUrl: `/api/buabot/bots/${encodeURIComponent(input.bot.id)}/desktop/screenshot?ts=${Date.now()}`,
    };
  }

  if (trimmed.startsWith("/key ")) {
    const keys = trimmed.slice(5).trim();
    await ensureRunning();
    const res = await input.agui.pressKeyInGui(session, { keys, agentId: input.bot.id });
    if (!res.ok) return { reply: `Key press failed: ${res.error}` };
    return {
      reply: `Pressed \`${keys}\` inside my mini-desktop.`,
      screenshotUrl: `/api/buabot/bots/${encodeURIComponent(input.bot.id)}/desktop/screenshot?ts=${Date.now()}`,
    };
  }

  if (trimmed.startsWith("/click ")) {
    const parts = trimmed.slice(7).trim().split(/\s+/);
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { reply: "Usage: `/click <x> <y>` (for example `/click 640 400`)." };
    }
    await ensureRunning();
    const res = await input.agui.clickInGui(session, { x, y, agentId: input.bot.id });
    if (!res.ok) return { reply: `Click failed: ${res.error}` };
    return {
      reply: `Clicked at **(${x}, ${y})** in my mini-desktop.`,
      screenshotUrl: `/api/buabot/bots/${encodeURIComponent(input.bot.id)}/desktop/screenshot?ts=${Date.now()}`,
    };
  }

  if (trimmed.startsWith("/tile ")) {
    const action = trimmed.slice(6).trim();
    await ensureRunning();
    const res = await input.agui.windowAction(session, { action, agentId: input.bot.id });
    if (!res.ok) return { reply: `Window tiling failed: ${res.error}` };
    return {
      reply: `Applied window layout **${action}**.`,
      screenshotUrl: `/api/buabot/bots/${encodeURIComponent(input.bot.id)}/desktop/screenshot?ts=${Date.now()}`,
    };
  }

  if (trimmed === "/shot" || trimmed === "/screenshot") {
    await ensureRunning();
    return {
      reply: `Captured live screenshot of **${session}**.`,
      screenshotUrl: `/api/buabot/bots/${encodeURIComponent(input.bot.id)}/desktop/screenshot?ts=${Date.now()}`,
    };
  }

  // Natural URL detection: "open https://..." or bare URL
  const urlMatch = trimmed.match(/(?:open|go to|visit|browse)\s+(https?:\/\/\S+|[\w-]+\.[a-z]{2,}\S*)/i);
  if (urlMatch?.[1]) {
    const rawUrl = urlMatch[1];
    const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    await ensureRunning();
    const res = await input.agui.openInGui(session, { url: normalizedUrl, agentId: input.bot.id });
    if (!res.ok) return { reply: `I tried opening ${normalizedUrl}, but got: ${res.error}` };
    return {
      reply: `Done — opened **${normalizedUrl}** on my mini-desktop! Watch the live preview on the right.`,
      screenshotUrl: `/api/buabot/bots/${encodeURIComponent(input.bot.id)}/desktop/screenshot?ts=${Date.now()}`,
    };
  }

  return {
    reply: `Got it! As **${input.bot.name}** (${input.bot.role}), I'm ready on my mini-desktop (\`${session}\`). Try \`/open <url>\`, \`/app terminal\`, \`/exec <cmd>\`, \`/shot\`, or type \`/help\` for all live desktop commands.`,
  };
}

export const layer = Layer.unwrap(
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    const aguiUrl = yield* Config.string("AGUI_URL").pipe(
      Config.withDefault("http://127.0.0.1:7800"),
      Effect.orElseSucceed(() => "http://127.0.0.1:7800"),
    );
    const store = new BuabotStore(config.stateDir);
    const agui = new AguiBridge(aguiUrl);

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

      return yield* Effect.tryPromise(async () => {
        // Health & daemon telemetry
        if (method === "GET" && subPath === "/agui/health") {
          return jsonResponse(await agui.health());
        }
        if (method === "GET" && subPath === "/agui/guis") {
          return jsonResponse(await agui.listGuis());
        }

        // Bots collection
        if (method === "GET" && subPath === "/bots") {
          const [bots, guisRes] = await Promise.all([store.list(), agui.listGuis()]);
          const guiByName = new Map(guisRes.guis.map((g) => [g.name, g]));
          return jsonResponse({
            bots: bots.map((bot) => ({
              ...bot,
              liveDesktop: guiByName.get(bot.desktop.sessionName) ?? null,
            })),
            aguiReachable: guisRes.ok,
            resources: guisRes.resources ?? null,
          });
        }

        if (method === "POST" && subPath === "/bots") {
          const body = await readJsonBody(request);
          const name = typeof body.name === "string" ? body.name : "New Bot";
          const created = await store.create({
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
          if (created.desktop.autoStart) {
            await agui.spawnGui({
              name: created.desktop.sessionName,
              agentId: created.id,
              width: created.desktop.width,
              height: created.desktop.height,
              url: created.desktop.defaultUrl,
              browser: created.desktop.browser,
              lite: created.desktop.lite,
            });
          }
          const liveDesktop = await agui.getGui(created.desktop.sessionName);
          return jsonResponse({ bot: { ...created, liveDesktop } }, 201);
        }

        // Single bot routes: /bots/:id and /bots/:id/...
        const botMatch = /^\/bots\/([^/]+)(\/.*)?$/.exec(subPath);
        if (!botMatch) {
          return jsonResponse({ error: "Not Found" }, 404);
        }
        const botId = decodeURIComponent(botMatch[1]!);
        const rest = botMatch[2] ?? "";
        const bot = await store.get(botId);
        if (!bot) {
          return jsonResponse({ error: `Bot '${botId}' not found` }, 404);
        }

        if (rest === "" && method === "GET") {
          const liveDesktop = await agui.getGui(bot.desktop.sessionName);
          return jsonResponse({ bot: { ...bot, liveDesktop } });
        }

        if (rest === "" && (method === "PATCH" || method === "PUT")) {
          const body = await readJsonBody(request);
          const updated = await store.update(botId, body as Parameters<BuabotStore["update"]>[1]);
          const liveDesktop = updated ? await agui.getGui(updated.desktop.sessionName) : null;
          return jsonResponse({ bot: updated ? { ...updated, liveDesktop } : null });
        }

        if (rest === "" && method === "DELETE") {
          await agui.stopGui(bot.desktop.sessionName);
          await store.remove(botId);
          return jsonResponse({ ok: true, id: botId });
        }

        // Bot chat messages
        if (rest === "/messages" && method === "POST") {
          const body = await readJsonBody(request);
          const content = typeof body.content === "string" ? body.content.trim() : "";
          if (!content) {
            return jsonResponse({ error: "Message content is required" }, 400);
          }
          await store.update(botId, { status: "working" });
          await store.appendMessage(botId, { role: "user", content });
          try {
            const result = await runBotSlashCommand({ bot, text: content, agui });
            const updated = await store.appendMessage(botId, {
              role: "bot",
              content: result.reply,
              ...(result.output ? { output: result.output } : {}),
              ...(result.screenshotUrl ? { screenshotUrl: result.screenshotUrl } : {}),
            });
            const finalBot = await store.update(botId, { status: "idle" });
            const liveDesktop = await agui.getGui(bot.desktop.sessionName);
            return jsonResponse({ bot: { ...(finalBot ?? updated ?? bot), liveDesktop } });
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            await store.appendMessage(botId, {
              role: "system",
              content: `Error: ${message}`,
            });
            const finalBot = await store.update(botId, { status: "blocked" });
            const liveDesktop = await agui.getGui(bot.desktop.sessionName);
            return jsonResponse({ bot: { ...(finalBot ?? bot), liveDesktop } });
          }
        }

        // Per-bot mini-desktop operations
        if (rest === "/desktop" && method === "GET") {
          const liveDesktop = await agui.getGui(bot.desktop.sessionName);
          return jsonResponse({
            running: liveDesktop !== null,
            sessionName: bot.desktop.sessionName,
            desktop: liveDesktop,
          });
        }

        if (rest === "/desktop/start" && method === "POST") {
          const body = await readJsonBody(request);
          const existing = await agui.getGui(bot.desktop.sessionName);
          if (existing) {
            return jsonResponse({ ok: true, desktop: existing });
          }
          const spawned = await agui.spawnGui({
            name: bot.desktop.sessionName,
            agentId: bot.id,
            width: typeof body.width === "number" ? body.width : bot.desktop.width,
            height: typeof body.height === "number" ? body.height : bot.desktop.height,
            url: typeof body.url === "string" ? body.url : bot.desktop.defaultUrl,
            browser: bot.desktop.browser,
            lite: typeof body.lite === "boolean" ? body.lite : bot.desktop.lite,
          });
          if (!spawned.ok) {
            return jsonResponse({ ok: false, error: spawned.error }, spawned.status);
          }
          return jsonResponse({
            ok: true,
            desktop: spawned.data?.gui ?? null,
            warning: spawned.data?.resource_warning ?? null,
          });
        }

        if (rest === "/desktop/stop" && method === "POST") {
          const res = await agui.stopGui(bot.desktop.sessionName);
          return jsonResponse({ ok: res.ok, error: res.error }, res.ok ? 200 : res.status);
        }

        if (rest === "/desktop/open" && method === "POST") {
          const body = await readJsonBody(request);
          const res = await agui.openInGui(bot.desktop.sessionName, {
            ...(typeof body.url === "string" ? { url: body.url } : {}),
            ...(typeof body.app === "string" ? { app: body.app } : {}),
            ...(typeof body.command === "string" ? { command: body.command } : {}),
            agentId: bot.id,
          });
          return jsonResponse(res.data ?? { ok: res.ok, error: res.error }, res.ok ? 200 : res.status);
        }

        if (rest === "/desktop/exec" && method === "POST") {
          const body = await readJsonBody(request);
          const command = typeof body.command === "string" ? body.command : "";
          const res = await agui.execInGui(bot.desktop.sessionName, {
            command,
            agentId: bot.id,
          });
          return jsonResponse(res.data ?? { ok: res.ok, error: res.error }, res.ok ? 200 : res.status);
        }

        if (rest === "/desktop/click" && method === "POST") {
          const body = await readJsonBody(request);
          const res = await agui.clickInGui(bot.desktop.sessionName, {
            x: Number(body.x ?? 0),
            y: Number(body.y ?? 0),
            agentId: bot.id,
          });
          return jsonResponse(res.data ?? { ok: res.ok, error: res.error }, res.ok ? 200 : res.status);
        }

        if (rest === "/desktop/type" && method === "POST") {
          const body = await readJsonBody(request);
          const res = await agui.typeInGui(bot.desktop.sessionName, {
            text: typeof body.text === "string" ? body.text : "",
            enter: Boolean(body.enter),
            agentId: bot.id,
          });
          return jsonResponse(res.data ?? { ok: res.ok, error: res.error }, res.ok ? 200 : res.status);
        }

        if (rest === "/desktop/key" && method === "POST") {
          const body = await readJsonBody(request);
          const res = await agui.pressKeyInGui(bot.desktop.sessionName, {
            keys: typeof body.keys === "string" ? body.keys : "Return",
            agentId: bot.id,
          });
          return jsonResponse(res.data ?? { ok: res.ok, error: res.error }, res.ok ? 200 : res.status);
        }

        if (rest === "/desktop/window" && method === "POST") {
          const body = await readJsonBody(request);
          const res = await agui.windowAction(bot.desktop.sessionName, {
            action: typeof body.action === "string" ? body.action : "maximize",
            agentId: bot.id,
          });
          return jsonResponse(res.data ?? { ok: res.ok, error: res.error }, res.ok ? 200 : res.status);
        }

        if (rest === "/desktop/need-human" && method === "POST") {
          const body = await readJsonBody(request);
          const reason =
            typeof body.reason === "string" ? body.reason : "Human control requested from BUABot";
          const res = await agui.needHuman(bot.desktop.sessionName, reason);
          if (res.ok) await store.update(botId, { status: "waiting" });
          return jsonResponse(res.data ?? { ok: res.ok, error: res.error }, res.ok ? 200 : res.status);
        }

        if (rest === "/desktop/resume" && method === "POST") {
          const res = await agui.resumeHuman(bot.desktop.sessionName);
          if (res.ok) await store.update(botId, { status: "idle" });
          return jsonResponse(res.data ?? { ok: res.ok, error: res.error }, res.ok ? 200 : res.status);
        }

        if (rest === "/desktop/sync-back" && method === "POST") {
          const res = await agui.syncBack(bot.desktop.sessionName);
          return jsonResponse(res.data ?? { ok: res.ok, error: res.error }, res.ok ? 200 : res.status);
        }

        if (rest === "/desktop/screenshot" && method === "GET") {
          const rawWidth = Number(url.searchParams.get("max_width") ?? "960");
          const maxWidth = Number.isFinite(rawWidth) && rawWidth > 0 ? rawWidth : 960;
          const png = await agui.screenshot(bot.desktop.sessionName, maxWidth);
          if (!png) {
            return jsonResponse({ error: "Screenshot unavailable" }, 404);
          }
          return HttpServerResponse.uint8Array(png, {
            contentType: "image/png",
            headers: { "cache-control": "no-store, no-transform" },
          });
        }

        return jsonResponse({ error: "Not Found" }, 404);
      }).pipe(
        Effect.catch((error) =>
          Effect.succeed(
            jsonResponse(
              { error: error instanceof Error ? error.message : String(error) },
              500,
            ),
          ),
        ),
      );
    });

    return HttpRouter.add("*", `${BUABOT_ROUTE_PREFIX}/*`, handler);
  }),
);
