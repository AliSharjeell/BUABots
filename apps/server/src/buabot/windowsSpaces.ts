// oxlint-disable effecttsgo/node-builtin-import -- Playwright manages its on-disk Chromium and profile outside the Effect runtime.
import * as NodeModule from "node:module";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type { BrowserContext, Page } from "playwright-core";
import { browserFiles, resolveAttachment } from "./browserFiles.ts";
import type { BotRecord } from "./BuabotStore.ts";
import { syncCookiesBidirectional, type SharedBrowserCookie } from "./sharedBrowserCookies.ts";

const load = NodeModule.createRequire(import.meta.url);
type Command = Record<string, unknown>;
type Reply = { value?: unknown; error?: string };
const failed = (error: string): Reply => ({ error });
const DEFAULT_BROWSER_HOME = "https://www.google.com/";
function urlFor(value: unknown) {
  if (!value) return DEFAULT_BROWSER_HOME;
  const trimmed = String(value).trim();
  if (!trimmed) return DEFAULT_BROWSER_HOME;
  const url = new URL(trimmed);
  if (!["http:", "https:"].includes(url.protocol)) throw Error("Use an HTTP or HTTPS address.");
  return url.href;
}
function executable(defaultPath: string) {
  if (NodeFS.existsSync(defaultPath)) return defaultPath;
  const root = NodePath.dirname(NodePath.dirname(NodePath.dirname(defaultPath)));
  if (!NodeFS.existsSync(root)) throw Error("Install Playwright Chromium for the BUABot server.");
  for (const dir of NodeFS.readdirSync(root)
    .filter((name) => /^chromium-\d+$/.test(name))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))) {
    const path = NodePath.join(root, dir, "chrome-win64", "chrome.exe");
    if (NodeFS.existsSync(path)) return path;
  }
  throw Error("Install Playwright Chromium for the BUABot server.");
}
async function injectCookiesSafely(
  context: BrowserContext,
  cookies: readonly SharedBrowserCookie[],
) {
  if (cookies.length === 0) return;
  try {
    await context.addCookies([...cookies]);
  } catch {
    for (const cookie of cookies) {
      try {
        await context.addCookies([cookie]);
      } catch {
        // Ignore a single malformed cookie so valid auth cookies still transfer.
      }
    }
  }
}

async function launch(
  bot: BotRecord,
  root: string,
  initialCookies: readonly SharedBrowserCookie[],
) {
  const { chromium } = load("playwright-core") as typeof import("playwright-core");
  const extension = NodePath.join(NodeOS.homedir(), ".agent-gui-terminal", "openbua", "dist");
  if (!NodeFS.existsSync(NodePath.join(extension, "bot.html")))
    throw Error("Install the OpenBUA Windows bundle first.");
  const url = urlFor(bot.desktop.defaultUrl);
  if (!/^[\w-]+$/.test(bot.id)) throw Error("Invalid bot ID");
  const context = await chromium.launchPersistentContext(
    NodePath.join(root, "bot-browsers", bot.id),
    {
      headless: true,
      executablePath: executable(chromium.executablePath()),
      chromiumSandbox: true,
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 2 / 3,
      acceptDownloads: false,
      args: [
        "--headless=new",
        "--disable-blink-features=AutomationControlled",
        "--disable-extensions-except=" + extension,
        "--load-extension=" + extension,
        "--disable-sync",
        "--disable-default-apps",
        "--renderer-process-limit=3",
        "--disable-features=MediaRouter,OptimizationHints,BackForwardCache",
        "--disable-gpu",
        "--no-first-run",
        "--disable-background-networking",
      ],
    },
  );
  try {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    });
    await injectCookiesSafely(context, initialCookies);
    const first = context.pages()[0] ?? (await context.newPage());
    const sw =
      context.serviceWorkers().find((sw) => sw.url().startsWith("chrome-extension://")) ??
      (await context.waitForEvent("serviceworker", {
        timeout: 8000,
        predicate: (sw) => sw.url().startsWith("chrome-extension://"),
      }));
    const bridgeUrl = new URL("bot.html#embedded", sw.url()).href;
    const bridge = await context.newPage();
    await bridge.goto(bridgeUrl);
    await bridge.waitForFunction("typeof globalThis.openBuaCommand === 'function'", undefined, {
      timeout: 5000,
    });
    await first.bringToFront();
    if (url !== "about:blank") await first.goto(url, { waitUntil: "commit", timeout: 15000 });
    const guard = () => {
      if (bridge.url() !== bridgeUrl) throw Error("OpenBUA disconnected. Restart the bot browser.");
    };
    async function tabs() {
      guard();
      return (await bridge.evaluate(
        `(async()=>{const t=await chrome.tabs.getCurrent();return (await chrome.tabs.query({windowId:t.windowId})).filter(p=>p.id!==t.id).map(({id,url,active,title})=>({id,url,active,title}))})()`,
      )) as { id: number; url: string; active: boolean; title: string }[];
    }
    // The same URL can be open in several tabs. Cache only identities confirmed
    // by Chromium. Switching a Playwright page affects this headless context alone.
    const known = new WeakMap<Page, number>();
    async function resolveTab(tab: { id: number; url: string }) {
      const pages = context.pages().filter((p) => p !== bridge && p.url() === tab.url);
      const cached = pages.find((p) => known.get(p) === tab.id);
      if (cached) return cached;
      if (pages.length === 1 && !known.has(pages[0]!)) {
        known.set(pages[0]!, tab.id);
        return pages[0];
      }
      try {
        for (const p of pages) {
          if (known.has(p)) continue;
          await p.bringToFront();
          const actual = (await tabs()).find((item) => item.active);
          if (!actual || actual.url !== tab.url) break;
          known.set(p, actual.id);
          if (actual.id === tab.id) return p;
        }
      } finally {
        if (pages.length)
          await bridge.evaluate(`chrome.tabs.update(${tab.id},{active:true}).then(()=>true)`);
      }
      return undefined;
    }
    const pointers = new WeakMap<Page, { x: number; y: number }>();
    async function execute(cmd: Command): Promise<Reply> {
      guard();
      if (cmd.op === "tool" || cmd.op === "catalog" || cmd.op === "workflow") {
        const value = await bridge.evaluate(
          async ({ op, args }) => {
            const host = globalThis as typeof globalThis & {
              openBuaCommand: (op: unknown, args: unknown) => Promise<unknown>;
            };
            return host.openBuaCommand(op, args ?? {});
          },
          { op: cmd.op, args: cmd.args },
        );
        return { value };
      }
      if (cmd.op === "files" || (cmd.op === "open" && cmd.app === "files"))
        return {
          value: await browserFiles(
            bot.workspacePath,
            String(cmd.folder ?? "downloads"),
            String(cmd.kind ?? "all"),
          ),
        };
      if (cmd.op === "open") {
        const address = urlFor(cmd.url);
        const page = await context.newPage();
        await page.bringToFront();
        await page.goto(address, { waitUntil: "commit", timeout: 15000 }).catch(() => {});
        return { value: await tabs() };
      }
      const all = await tabs();
      if (cmd.op === "list") return { value: all };
      if (cmd.op === "switch") {
        const tab = all.find((t) => t.id === cmd.id);
        if (!tab) return failed("Unknown tab.");
        await bridge.evaluate(`chrome.tabs.update(${tab.id},{active:true}).then(()=>true)`);
        return { value: await tabs() };
      }
      const tab = all.find((t) => t.active);
      if (!tab) return failed("No active tab. Open a tab in the bot browser.");
      if (cmd.tabId != null && cmd.tabId !== tab.id)
        return failed("The tab changed. Wait for a fresh preview.");
      const page = await resolveTab(tab);
      if (!page) return failed("The active tab changed. Refresh the preview.");
      if (cmd.op === "shot") {
        const large = cmd.height === 720;
        const image = await page.screenshot({
          type: "jpeg",
          quality: large ? 80 : 64,
          scale: large ? "css" : "device",
          timeout: 3000,
        });
        if (page.url() !== tab.url || !(await tabs()).some((t) => t.id === tab.id && t.active))
          return failed("The page changed during capture.");
        return {
          value: {
            frame: "data:image/jpeg;base64," + image.toString("base64"),
            width: large ? 1280 : 853,
            height: large ? 720 : 480,
            pointer: pointers.get(page),
            tabId: tab.id,
            url: tab.url,
            tabs: all,
          },
        };
      }
      if (cmd.op === "upload") {
        if (!/^https?:/.test(tab.url) || cmd.origin !== new URL(tab.url).origin)
          return failed(
            "Check the current page and specify its exact origin before attaching files.",
          );
        const path = await resolveAttachment(
          bot.workspacePath,
          String(cmd.folder),
          String(cmd.name),
        );
        const inputs = page.locator("input[type=file]");
        const input = cmd.selector ? inputs.and(page.locator(String(cmd.selector))) : inputs;
        if ((await input.count()) !== 1)
          return failed("Choose one file input. Use a specific CSS selector if there are several.");
        const element = await input.elementHandle({ timeout: 2000 });
        if (!element || page.url() !== tab.url) return failed("The page changed. Inspect again.");
        try {
          await element.setInputFiles(path, { timeout: 10000 });
        } finally {
          await element.dispose();
        }
        return { value: { attached: cmd.name, origin: cmd.origin } };
      }
      if (cmd.op === "close") {
        const targetTab =
          typeof cmd.id === "number" ? (all.find((t) => t.id === cmd.id) ?? tab) : tab;
        const targetPage = targetTab.id === tab.id ? page : await resolveTab(targetTab);
        if (!targetPage) return failed("Tab not found.");
        if (all.length <= 1) {
          await targetPage
            .goto(DEFAULT_BROWSER_HOME, { waitUntil: "commit", timeout: 15000 })
            .catch(() => {});
          return { value: await tabs() };
        }
        await targetPage.close();
        await context
          .pages()
          .find((p) => p !== bridge && !p.isClosed())
          ?.bringToFront();
        return { value: await tabs() };
      }
      if (cmd.op === "navigate") await page.goto(urlFor(cmd.url), { waitUntil: "commit" });
      else if (cmd.op === "back") await page.goBack({ waitUntil: "commit" });
      else if (cmd.op === "forward") await page.goForward({ waitUntil: "commit" });
      else if (cmd.op === "reload") await page.reload({ waitUntil: "commit" });
      else if (cmd.op === "type") await page.keyboard.insertText(String(cmd.text ?? ""));
      else if (cmd.op === "key") {
        const raw = String(cmd.key);
        const key =
          [
            "Enter",
            "Escape",
            "Backspace",
            "Delete",
            "Tab",
            "Space",
            "Home",
            "End",
            "PageDown",
            "PageUp",
            "ArrowUp",
            "ArrowDown",
            "ArrowLeft",
            "ArrowRight",
          ].find(
            (k) =>
              k.toLowerCase() === raw.toLowerCase() ||
              k === "Arrow" + raw[0]?.toUpperCase() + raw.slice(1),
          ) ?? raw;
        if (
          !/^(Enter|Escape|Backspace|Delete|Tab|Space|Home|End|PageDown|PageUp|Arrow(Up|Down|Left|Right)|Control\+[acvx])$/i.test(
            key,
          )
        )
          return failed("Unsupported key");
        await page.keyboard.press(key);
      } else if (cmd.op === "click" || cmd.op === "scroll") {
        const { x, y } = cmd;
        if (typeof x !== "number" || typeof y !== "number" || !(x >= 0 && x < 1 && y >= 0 && y < 1))
          return failed("Click within the preview.");
        pointers.set(page, { x, y });
        await page.mouse.move(x * 1280, y * 720, { steps: 4 });
        if (cmd.op === "click") await page.mouse.click(x * 1280, y * 720);
        else await page.mouse.wheel(0, -120 * Math.min(10, Math.max(-10, Number(cmd.delta))));
      } else return failed("Unknown browser operation.");
      return { value: { dispatched: cmd.op } };
    }
    return { context, execute, paused: false, busy: false };
  } catch (error) {
    await context.close();
    throw error;
  }
}

export const makeWindowsSpaces = Effect.fn("WindowsSpaces.make")(function* (root: string) {
  const platform = yield* HostProcess.Platform;
  const clock = yield* Clock.Clock;
  const spaces = new Map<string, Awaited<ReturnType<typeof launch>>>();
  const starting = new Set<string>();
  const cookieVaultPath = NodePath.join(root, "bot-browsers", "_shared-cookies.json");
  const nowSeconds = () => clock.currentTimeMillisUnsafe() / 1000;

  const syncCookiesFrom = async (sourceBotId: string, sourceContext: BrowserContext) => {
    const now = nowSeconds();
    const live = await sourceContext.cookies().catch(() => []);
    const merged = syncCookiesBidirectional(cookieVaultPath, live, now, platform === "win32");
    for (const [otherId, other] of spaces.entries()) {
      if (otherId === sourceBotId || other.busy) continue;
      await injectCookiesSafely(other.context, merged);
    }
    return merged;
  };

  const harvestAllRunningCookies = async () => {
    const now = nowSeconds();
    const collected: unknown[] = [];
    for (const other of spaces.values()) {
      const live = await other.context.cookies().catch(() => []);
      collected.push(...live);
    }
    return syncCookiesBidirectional(cookieVaultPath, collected, now, platform === "win32");
  };

  const current = (bot: BotRecord) => {
    const space = spaces.get(bot.id);
    return space
      ? {
          name: bot.desktop.sessionName,
          os_platform: "windows-native",
          status: "running",
          human_needed: space.paused,
        }
      : null;
  };
  async function run(bot: BotRecord, input: unknown, human = false): Promise<Reply> {
    try {
      if (!input || typeof input !== "object") return failed("Missing command");
      const cmd = input as Command;
      const space = spaces.get(bot.id);
      if (starting.has(bot.id)) return failed("Browser is starting.");
      if (cmd.op === "start") {
        if (platform !== "win32")
          return failed("The private Windows browser requires a Windows host.");
        if (!space) {
          starting.add(bot.id);
          try {
            const sharedCookies = await harvestAllRunningCookies();
            const opened = await launch(bot, root, sharedCookies);
            spaces.set(bot.id, opened);
            opened.context.once("close", () => {
              if (spaces.get(bot.id) === opened) spaces.delete(bot.id);
            });
          } finally {
            starting.delete(bot.id);
          }
        }
        return { value: "Started" };
      }
      if (cmd.op === "stop") {
        if (space) {
          await syncCookiesFrom(bot.id, space.context);
          await space.context.close();
        }
        return { value: "Stopped" };
      }
      if (!space) return failed("Start the bot browser first.");
      if (cmd.op === "pause" || cmd.op === "resume") {
        if (space.busy) return failed("Wait for the current action to finish.");
        space.paused = cmd.op === "pause";
        if (cmd.op === "resume") {
          await syncCookiesFrom(bot.id, space.context);
        }
        return { value: {} };
      }
      if (cmd.op === "sync_sessions") {
        const merged = await syncCookiesFrom(bot.id, space.context);
        return { value: { syncedCookies: merged.length } };
      }
      if (human && cmd.op === "shot") return await space.execute(cmd);
      // Human can co-browse alongside the agent anytime without toggling Take Control.
      if (!human && space.paused) return failed("User has control.");
      if (space.busy) return failed("A browser action is still in progress.");
      space.busy = true;
      try {
        return await space.execute(cmd);
      } finally {
        space.busy = false;
      }
    } catch (error) {
      return failed(error instanceof Error ? error.message : String(error));
    }
  }
  return {
    current,
    run,
    close: async () => {
      await harvestAllRunningCookies().catch(() => {});
      await Promise.allSettled([...spaces.values()].map((s) => s.context.close()));
    },
  };
});
