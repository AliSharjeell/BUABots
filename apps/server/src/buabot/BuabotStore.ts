import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

export type BotAvatarMaterial = "flat" | "fluffy" | "glass";
export type BotAvatarMood = "neutral" | "happy";
export type BotAvatarState = "idle" | "thinking" | "working" | "waiting" | "blocked" | "done";

export interface BotAvatarDefinition {
  readonly version: 1;
  readonly id: string;
  readonly name: string;
  readonly body: { readonly path: string };
  readonly eyes: {
    readonly x: number;
    readonly y: number;
    readonly spacing: number;
    readonly scale: number;
  };
}

export interface BotAvatarConfig {
  readonly presetId: string;
  readonly customDefinition?: BotAvatarDefinition | null | undefined;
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
  readonly command?: string | undefined;
  readonly output?: string | undefined;
  readonly screenshotUrl?: string | undefined;
}

export interface BotRecord {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly instructions: string;
  readonly status: BotAvatarState;
  readonly avatar: BotAvatarConfig;
  readonly desktop: BotDesktopConfig;
  readonly linkedThreadId?: string | null | undefined;
  readonly linkedEnvironmentId?: string | null | undefined;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly messages: ReadonlyArray<BotMessage>;
}

interface PersistedBotsFile {
  readonly version: 1;
  readonly bots: ReadonlyArray<BotRecord>;
}

let idCounter = 0;

function makeId(prefix: string, nowMs: number): string {
  idCounter += 1;
  return `${prefix}-${nowMs.toString(36)}-${idCounter.toString(36)}`;
}

export function slugifyBotSession(name: string, id: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20);
  const suffix = id.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(-6);
  return `buabot-${base || "bot"}-${suffix}`;
}

function createStarterBots(nowIso: string): ReadonlyArray<BotRecord> {
  return [
    {
      id: "bot-atlas",
      name: "Atlas",
      role: "Research & Web Operator",
      instructions:
        "Autonomous browser and desktop operator running inside its own isolated Linux mini-desktop.",
      status: "idle",
      avatar: {
        presetId: "rocket",
        customDefinition: null,
        color: "#ff6a1a",
        eyeColor: "#151515",
        material: "fluffy",
        depth: 7,
        mood: "happy",
      },
      desktop: {
        sessionName: "buabot-atlas",
        defaultUrl: "https://news.ycombinator.com",
        width: 1280,
        height: 800,
        lite: false,
        autoStart: false,
        browser: "chrome",
      },
      linkedThreadId: null,
      linkedEnvironmentId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      messages: [
        {
          id: "msg-welcome-atlas",
          role: "bot",
          content:
            "Hi! I'm Atlas. Start my mini-desktop on the right to watch me live, or send commands like `/open https://github.com`, `/app terminal`, `/exec uname -a`, `/shot`, or `/type hello`.",
          createdAt: nowIso,
        },
      ],
    },
    {
      id: "bot-pixel",
      name: "Pixel",
      role: "QA & Desktop Automation",
      instructions:
        "Tests web apps, inspects layouts, runs terminal checks, and captures screenshots inside an isolated desktop.",
      status: "idle",
      avatar: {
        presetId: "cat",
        customDefinition: null,
        color: "#3b82f6",
        eyeColor: "#151515",
        material: "glass",
        depth: 8,
        mood: "neutral",
      },
      desktop: {
        sessionName: "buabot-pixel",
        defaultUrl: "https://example.com",
        width: 1280,
        height: 800,
        lite: false,
        autoStart: false,
        browser: "chrome",
      },
      linkedThreadId: null,
      linkedEnvironmentId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      messages: [
        {
          id: "msg-welcome-pixel",
          role: "bot",
          content:
            "Pixel ready! Boot my personal mini-desktop to preview apps side-by-side or run shell commands inside my X11 workspace.",
          createdAt: nowIso,
        },
      ],
    },
  ];
}

export interface BuabotStoreHandle {
  readonly list: () => Effect.Effect<ReadonlyArray<BotRecord>>;
  readonly get: (id: string) => Effect.Effect<BotRecord | null>;
  readonly create: (input: {
    readonly name: string;
    readonly role?: string;
    readonly instructions?: string;
    readonly avatar: Partial<BotAvatarConfig>;
    readonly desktop?: Partial<BotDesktopConfig>;
  }) => Effect.Effect<BotRecord>;
  readonly update: (
    id: string,
    patch: Partial<{
      readonly name: string;
      readonly role: string;
      readonly instructions: string;
      readonly status: BotAvatarState;
      readonly avatar: Partial<BotAvatarConfig>;
      readonly desktop: Partial<BotDesktopConfig>;
      readonly linkedThreadId: string | null;
      readonly linkedEnvironmentId: string | null;
    }>,
  ) => Effect.Effect<BotRecord | null>;
  readonly appendMessage: (
    id: string,
    message: Omit<BotMessage, "id" | "createdAt">,
  ) => Effect.Effect<BotRecord | null>;
  readonly remove: (id: string) => Effect.Effect<BotRecord | null>;
}

export const makeBuabotStore = Effect.fn("BuabotStore.make")(function* (stateDir: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const filePath = path.join(stateDir, "buabot-bots.json");
  let cache: BotRecord[] | null = null;

  const nowIso = Effect.map(Clock.currentTimeMillis, (ms) =>
    DateTime.formatIso(DateTime.makeUnsafe(ms)),
  );

  const save = Effect.fn("BuabotStore.save")(function* () {
    if (cache === null) return;
    yield* fs.makeDirectory(path.dirname(filePath), { recursive: true }).pipe(Effect.ignore);
    const payload: PersistedBotsFile = { version: 1, bots: cache };
    yield* fs.writeFileString(filePath, JSON.stringify(payload, null, 2)).pipe(Effect.ignore);
  });

  const load = Effect.fn("BuabotStore.load")(function* () {
    if (cache !== null) return cache;
    const raw = yield* fs.readFileString(filePath).pipe(Effect.orElseSucceed(() => ""));
    if (raw.length > 0) {
      try {
        const parsed = JSON.parse(raw) as Partial<PersistedBotsFile>;
        if (Array.isArray(parsed.bots)) {
          cache = [...parsed.bots];
          return cache;
        }
      } catch {
        // Corrupt file falls back to starter bots below.
      }
    }
    const iso = yield* nowIso;
    cache = [...createStarterBots(iso)];
    yield* save();
    return cache;
  });

  const handle: BuabotStoreHandle = {
    list: () => load(),
    get: (id) =>
      Effect.map(load(), (bots) => bots.find((bot) => bot.id === id) ?? null),
    create: (input) =>
      Effect.gen(function* () {
        const bots = yield* load();
        const nowMs = yield* Clock.currentTimeMillis;
        const iso = DateTime.formatIso(DateTime.makeUnsafe(nowMs));
        const id = makeId("bot", nowMs);
        const name = input.name.trim() || "New Bot";
        const bot: BotRecord = {
          id,
          name,
          role: input.role?.trim() || "Autonomous Bot",
          instructions:
            input.instructions?.trim() ||
            "Operates inside its own isolated agent-gui-terminal mini-desktop.",
          status: "idle",
          avatar: {
            presetId: input.avatar.presetId || "cat",
            customDefinition: input.avatar.customDefinition ?? null,
            color: input.avatar.color || "#ff6a1a",
            eyeColor: input.avatar.eyeColor || "#151515",
            material: input.avatar.material || "fluffy",
            depth: typeof input.avatar.depth === "number" ? input.avatar.depth : 7,
            mood: input.avatar.mood || "happy",
          },
          desktop: {
            sessionName: input.desktop?.sessionName?.trim() || slugifyBotSession(name, id),
            defaultUrl: input.desktop?.defaultUrl?.trim() || "https://example.com",
            width: input.desktop?.width ?? 1280,
            height: input.desktop?.height ?? 800,
            lite: input.desktop?.lite ?? false,
            autoStart: input.desktop?.autoStart ?? false,
            browser: input.desktop?.browser?.trim() || "chrome",
          },
          linkedThreadId: null,
          linkedEnvironmentId: null,
          createdAt: iso,
          updatedAt: iso,
          messages: [
            {
              id: makeId("msg", nowMs),
              role: "bot",
              content: `Hello! I'm ${name}. Start my mini-desktop to see my live screen, or type commands like \`/open https://github.com\`, \`/app terminal\`, \`/exec ls -la\`, or \`/shot\`.`,
              createdAt: iso,
            },
          ],
        };
        bots.unshift(bot);
        yield* save();
        return bot;
      }),
    update: (id, patch) =>
      Effect.gen(function* () {
        const bots = yield* load();
        const index = bots.findIndex((bot) => bot.id === id);
        if (index === -1) return null;
        const current = bots[index]!;
        const iso = yield* nowIso;
        const updated: BotRecord = {
          ...current,
          name: patch.name !== undefined ? patch.name.trim() || current.name : current.name,
          role: patch.role !== undefined ? patch.role.trim() : current.role,
          instructions:
            patch.instructions !== undefined ? patch.instructions.trim() : current.instructions,
          status: patch.status ?? current.status,
          avatar: patch.avatar ? { ...current.avatar, ...patch.avatar } : current.avatar,
          desktop: patch.desktop ? { ...current.desktop, ...patch.desktop } : current.desktop,
          linkedThreadId:
            patch.linkedThreadId !== undefined ? patch.linkedThreadId : current.linkedThreadId,
          linkedEnvironmentId:
            patch.linkedEnvironmentId !== undefined
              ? patch.linkedEnvironmentId
              : current.linkedEnvironmentId,
          updatedAt: iso,
        };
        bots[index] = updated;
        yield* save();
        return updated;
      }),
    appendMessage: (id, message) =>
      Effect.gen(function* () {
        const bots = yield* load();
        const index = bots.findIndex((bot) => bot.id === id);
        if (index === -1) return null;
        const current = bots[index]!;
        const nowMs = yield* Clock.currentTimeMillis;
        const iso = DateTime.formatIso(DateTime.makeUnsafe(nowMs));
        const nextMessage: BotMessage = {
          ...message,
          id: makeId("msg", nowMs),
          createdAt: iso,
        };
        const updated: BotRecord = {
          ...current,
          updatedAt: iso,
          messages: [...current.messages, nextMessage].slice(-200),
        };
        bots[index] = updated;
        yield* save();
        return updated;
      }),
    remove: (id) =>
      Effect.gen(function* () {
        const bots = yield* load();
        const index = bots.findIndex((bot) => bot.id === id);
        if (index === -1) return null;
        const [removed] = bots.splice(index, 1);
        yield* save();
        return removed ?? null;
      }),
  };

  return handle;
});
