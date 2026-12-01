import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeCrypto from "node:crypto";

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
  readonly customDefinition?: BotAvatarDefinition | null;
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

export interface BotRecord {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly instructions: string;
  readonly status: BotAvatarState;
  readonly avatar: BotAvatarConfig;
  readonly desktop: BotDesktopConfig;
  readonly linkedThreadId?: string | null;
  readonly linkedEnvironmentId?: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly messages: ReadonlyArray<BotMessage>;
}

interface PersistedBotsFile {
  readonly version: 1;
  readonly bots: ReadonlyArray<BotRecord>;
}

export function slugifyBotSession(name: string, id: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20);
  const suffix = id.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 6);
  return `buabot-${base || "bot"}-${suffix}`;
}

function createStarterBots(): ReadonlyArray<BotRecord> {
  const now = new Date().toISOString();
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
      createdAt: now,
      updatedAt: now,
      messages: [
        {
          id: "msg-welcome-atlas",
          role: "bot",
          content:
            "Hi! I'm Atlas. Start my mini-desktop on the right to watch me live, or send commands like `/open https://github.com`, `/app terminal`, `/exec uname -a`, `/shot`, or `/type hello`.",
          createdAt: now,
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
      createdAt: now,
      updatedAt: now,
      messages: [
        {
          id: "msg-welcome-pixel",
          role: "bot",
          content:
            "Pixel ready! Boot my personal mini-desktop to preview apps side-by-side or run shell commands inside my X11 workspace.",
          createdAt: now,
        },
      ],
    },
  ];
}

export class BuabotStore {
  private readonly filePath: string;
  private cache: BotRecord[] | null = null;

  constructor(stateDir: string) {
    this.filePath = NodePath.join(stateDir, "buabot-bots.json");
  }

  private async load(): Promise<BotRecord[]> {
    if (this.cache !== null) return this.cache;
    try {
      const raw = await NodeFSP.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<PersistedBotsFile>;
      if (Array.isArray(parsed.bots)) {
        this.cache = [...parsed.bots];
        return this.cache;
      }
    } catch {
      // First run: seed starter bots below.
    }
    this.cache = [...createStarterBots()];
    await this.save();
    return this.cache;
  }

  private async save(): Promise<void> {
    if (this.cache === null) return;
    await NodeFSP.mkdir(NodePath.dirname(this.filePath), { recursive: true });
    const payload: PersistedBotsFile = { version: 1, bots: this.cache };
    await NodeFSP.writeFile(this.filePath, JSON.stringify(payload, null, 2), "utf8");
  }

  async list(): Promise<ReadonlyArray<BotRecord>> {
    return this.load();
  }

  async get(id: string): Promise<BotRecord | null> {
    const bots = await this.load();
    return bots.find((bot) => bot.id === id) ?? null;
  }

  async create(input: {
    readonly name: string;
    readonly role?: string;
    readonly instructions?: string;
    readonly avatar: Partial<BotAvatarConfig>;
    readonly desktop?: Partial<BotDesktopConfig>;
  }): Promise<BotRecord> {
    const bots = await this.load();
    const id = `bot-${NodeCrypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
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
      createdAt: now,
      updatedAt: now,
      messages: [
        {
          id: `msg-${NodeCrypto.randomUUID().slice(0, 8)}`,
          role: "bot",
          content: `Hello! I'm ${name}. Start my mini-desktop to see my live screen, or type commands like \`/open https://github.com\`, \`/app terminal\`, \`/exec ls -la\`, or \`/shot\`.`,
          createdAt: now,
        },
      ],
    };
    bots.unshift(bot);
    await this.save();
    return bot;
  }

  async update(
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
  ): Promise<BotRecord | null> {
    const bots = await this.load();
    const index = bots.findIndex((bot) => bot.id === id);
    if (index === -1) return null;
    const current = bots[index]!;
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
      updatedAt: new Date().toISOString(),
    };
    bots[index] = updated;
    await this.save();
    return updated;
  }

  async appendMessage(
    id: string,
    message: Omit<BotMessage, "id" | "createdAt">,
  ): Promise<BotRecord | null> {
    const bots = await this.load();
    const index = bots.findIndex((bot) => bot.id === id);
    if (index === -1) return null;
    const current = bots[index]!;
    const nextMessage: BotMessage = {
      ...message,
      id: `msg-${NodeCrypto.randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    };
    const updated: BotRecord = {
      ...current,
      updatedAt: nextMessage.createdAt,
      messages: [...current.messages, nextMessage].slice(-200),
    };
    bots[index] = updated;
    await this.save();
    return updated;
  }

  async remove(id: string): Promise<BotRecord | null> {
    const bots = await this.load();
    const index = bots.findIndex((bot) => bot.id === id);
    if (index === -1) return null;
    const [removed] = bots.splice(index, 1);
    await this.save();
    return removed ?? null;
  }
}
