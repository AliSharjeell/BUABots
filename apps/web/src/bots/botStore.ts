import { create } from "zustand";
import { ALL_AVATAR_PRESETS } from "./BotAvatarCanvas";
import {
  buabotApi,
  type AguiResources,
  type BotAvatarConfig,
  type BotAvatarMaterial,
  type BotRecord,
  type CreateBotPayload,
} from "./types";

export type WorkspaceLayoutMode = "chat" | "split" | "desktop";

export interface ServiceLoginSession {
  readonly id: string;
  readonly label: string;
  readonly url: string;
  readonly botId: string;
}

const RANDOM_BOT_NAMES = [
  "Nova",
  "Milo",
  "Kira",
  "Echo",
  "Sora",
  "Luma",
  "Iris",
  "Nori",
  "Cleo",
  "Otis",
  "Finn",
  "Rory",
  "Juno",
  "Mina",
  "Toby",
  "Zara",
  "Kai",
  "Vex",
  "Bram",
  "Aria",
] as const;

const RANDOM_BOT_COLORS = [
  "#ff6a1a",
  "#3b82f6",
  "#10b981",
  "#8b5cf6",
  "#ec4899",
  "#f59e0b",
  "#06b6d4",
  "#ef4444",
  "#84cc16",
  "#6366f1",
  "#14b8a6",
] as const;

const RANDOM_MATERIALS: ReadonlyArray<BotAvatarMaterial> = ["fluffy", "glass", "flat"];

function pickRandomBotIdentity(existingBots: ReadonlyArray<BotRecord>): {
  readonly name: string;
  readonly avatar: BotAvatarConfig;
} {
  const taken = new Set(existingBots.map((b) => b.name.trim().toLowerCase()));
  const available = RANDOM_BOT_NAMES.filter((candidate) => !taken.has(candidate.toLowerCase()));
  const pool = available.length > 0 ? available : RANDOM_BOT_NAMES;
  const baseName = pool[Math.floor(Math.random() * pool.length)] ?? "Nova";
  const name = taken.has(baseName.toLowerCase())
    ? `${baseName} ${existingBots.length + 1}`
    : baseName;
  const preset =
    ALL_AVATAR_PRESETS[Math.floor(Math.random() * ALL_AVATAR_PRESETS.length)] ??
    ALL_AVATAR_PRESETS[0]!;
  const color =
    RANDOM_BOT_COLORS[Math.floor(Math.random() * RANDOM_BOT_COLORS.length)] ?? "#3b82f6";
  const material =
    RANDOM_MATERIALS[Math.floor(Math.random() * RANDOM_MATERIALS.length)] ?? "fluffy";
  return {
    name,
    avatar: {
      presetId: preset.id,
      customDefinition: null,
      color,
      eyeColor: "#151515",
      material,
      depth: 6 + Math.floor(Math.random() * 4),
      mood: "happy",
    },
  };
}

interface BotStoreState {
  bots: ReadonlyArray<BotRecord>;
  selectedBotId: string | null;
  aguiReachable: boolean;
  resources: AguiResources | null;
  loading: boolean;
  initialized: boolean;
  error: string | null;
  creatorOpen: boolean;
  editingBotId: string | null;
  workspaceLayout: WorkspaceLayoutMode;
  serviceLogin: ServiceLoginSession | null;
  serviceLoginBusyId: string | null;
  quickCreating: boolean;
  desktopBusyBotIds: Record<string, boolean>;
  sendingBotIds: Record<string, boolean>;

  refreshBots: (silent?: boolean) => Promise<void>;
  selectBot: (id: string | null) => void;
  setWorkspaceLayout: (layout: WorkspaceLayoutMode) => void;
  openCreator: (editingBotId?: string | null) => void;
  closeCreator: () => void;
  createBot: (payload: CreateBotPayload) => Promise<BotRecord>;
  quickCreateBot: () => Promise<BotRecord>;
  openServiceLogin: (service: {
    readonly id: string;
    readonly label: string;
    readonly url: string;
  }) => Promise<void>;
  finishServiceLogin: () => Promise<void>;
  updateBot: (id: string, patch: Partial<CreateBotPayload>) => Promise<BotRecord>;
  linkBotThread: (
    id: string,
    link: {
      readonly linkedEnvironmentId: string | null;
      readonly linkedProjectId: string | null;
      readonly linkedThreadId: string | null;
    },
  ) => Promise<BotRecord>;
  deleteBot: (id: string) => Promise<void>;
  sendMessage: (id: string, content: string) => Promise<void>;
  startDesktop: (
    id: string,
    options?: { readonly url?: string; readonly lite?: boolean },
  ) => Promise<void>;
  stopDesktop: (id: string) => Promise<void>;
  refreshBotDesktop: (id: string) => Promise<void>;
}

const SELECTED_BOT_STORAGE_KEY = "buabot:selected-bot-id";

function readStoredSelectedBotId(): string | null {
  try {
    return window.localStorage.getItem(SELECTED_BOT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredSelectedBotId(id: string | null): void {
  try {
    if (id === null) window.localStorage.removeItem(SELECTED_BOT_STORAGE_KEY);
    else window.localStorage.setItem(SELECTED_BOT_STORAGE_KEY, id);
  } catch {
    // Ignore storage unavailability.
  }
}

export const useBotStore = create<BotStoreState>((set, get) => ({
  bots: [],
  selectedBotId: typeof window !== "undefined" ? readStoredSelectedBotId() : null,
  aguiReachable: false,
  resources: null,
  loading: false,
  initialized: false,
  error: null,
  creatorOpen: false,
  editingBotId: null,
  workspaceLayout: "split",
  serviceLogin: null,
  serviceLoginBusyId: null,
  quickCreating: false,
  desktopBusyBotIds: {},
  sendingBotIds: {},

  refreshBots: async (silent = false) => {
    if (get().loading && !get().initialized) return;
    if (!silent) set({ loading: true, error: null });
    try {
      const data = await buabotApi.listBots();
      const currentSelected = get().selectedBotId;
      const stillExists = data.bots.some((bot) => bot.id === currentSelected);
      const nextSelected = stillExists ? currentSelected : (data.bots[0]?.id ?? null);
      if (nextSelected !== currentSelected) {
        writeStoredSelectedBotId(nextSelected);
      }
      set({
        bots: data.bots,
        selectedBotId: nextSelected,
        aguiReachable: data.aguiReachable,
        resources: data.resources,
        loading: false,
        initialized: true,
        error: null,
      });
    } catch (error) {
      set({
        loading: false,
        initialized: true,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },

  selectBot: (id) => {
    writeStoredSelectedBotId(id);
    set((state) => ({
      selectedBotId: id,
      ...(state.serviceLogin && state.serviceLogin.botId !== id ? { serviceLogin: null } : {}),
    }));
  },

  setWorkspaceLayout: (layout) => {
    set({
      workspaceLayout: layout,
      ...(layout !== "desktop" ? { serviceLogin: null } : {}),
    });
  },

  openCreator: (editingBotId = null) => {
    set({ creatorOpen: true, editingBotId });
  },

  closeCreator: () => {
    set({ creatorOpen: false, editingBotId: null });
  },

  createBot: async (payload) => {
    const { bot } = await buabotApi.createBot(payload);
    writeStoredSelectedBotId(bot.id);
    set((state) => ({
      bots: [bot, ...state.bots],
      selectedBotId: bot.id,
      creatorOpen: false,
      editingBotId: null,
    }));
    return bot;
  },

  quickCreateBot: async () => {
    if (get().quickCreating) {
      const existing = get().bots[0];
      if (existing) return existing;
    }
    set({ quickCreating: true, error: null });
    try {
      const { name, avatar } = pickRandomBotIdentity(get().bots);
      const created = await get().createBot({
        name,
        role: "",
        instructions: "",
        avatar,
        desktop: {
          osPlatform: "linux",
          defaultUrl: "",
          width: 1280,
          height: 800,
          lite: false,
          autoStart: false,
        },
      });
      set({ workspaceLayout: "split", serviceLogin: null });
      return created;
    } finally {
      set({ quickCreating: false });
    }
  },

  openServiceLogin: async (service) => {
    set({ serviceLoginBusyId: service.id, error: null });
    try {
      let targetBot = get().bots.find((b) => b.id === get().selectedBotId) ?? get().bots[0] ?? null;
      if (!targetBot) {
        targetBot = await get().quickCreateBot();
      }
      writeStoredSelectedBotId(targetBot.id);
      set({
        selectedBotId: targetBot.id,
        workspaceLayout: "desktop",
        serviceLogin: {
          id: service.id,
          label: service.label,
          url: service.url,
          botId: targetBot.id,
        },
      });
      const wasRunning = targetBot.liveDesktop !== null;
      if (!wasRunning) {
        await get().startDesktop(targetBot.id, { url: service.url });
      } else {
        await buabotApi.openInDesktop(targetBot.id, { url: service.url });
      }
      await buabotApi.needHuman(targetBot.id, `Sign in to ${service.label}`).catch(() => {});
      await get().refreshBotDesktop(targetBot.id);
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error) });
    } finally {
      set({ serviceLoginBusyId: null });
    }
  },

  finishServiceLogin: async () => {
    const active = get().serviceLogin;
    if (active) {
      await buabotApi.resumeHuman(active.botId).catch(() => {});
      await get().refreshBotDesktop(active.botId);
    }
    set({ serviceLogin: null, workspaceLayout: "split" });
  },

  updateBot: async (id, patch) => {
    const { bot } = await buabotApi.updateBot(id, patch);
    set((state) => ({
      bots: state.bots.map((item) => (item.id === id ? bot : item)),
      creatorOpen: false,
      editingBotId: null,
    }));
    return bot;
  },

  linkBotThread: async (id, link) => {
    const { bot } = await buabotApi.updateBot(id, link);
    set((state) => ({
      bots: state.bots.map((item) => (item.id === id ? bot : item)),
    }));
    return bot;
  },

  deleteBot: async (id) => {
    set({ error: null });
    try {
      await buabotApi.deleteBot(id);
      set((state) => {
        const remaining = state.bots.filter((item) => item.id !== id);
        const nextSelected =
          state.selectedBotId === id ? (remaining[0]?.id ?? null) : state.selectedBotId;
        writeStoredSelectedBotId(nextSelected);
        return {
          bots: remaining,
          selectedBotId: nextSelected,
          error: null,
        };
      });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  },

  sendMessage: async (id, content) => {
    set((state) => ({
      sendingBotIds: { ...state.sendingBotIds, [id]: true },
      bots: state.bots.map((bot) => (bot.id === id ? { ...bot, status: "working" } : bot)),
    }));
    try {
      const { bot } = await buabotApi.sendMessage(id, content);
      set((state) => ({
        bots: state.bots.map((item) => (item.id === id ? bot : item)),
      }));
    } finally {
      set((state) => ({
        sendingBotIds: { ...state.sendingBotIds, [id]: false },
      }));
    }
  },

  startDesktop: async (id, options) => {
    set((state) => ({
      desktopBusyBotIds: { ...state.desktopBusyBotIds, [id]: true },
      error: null,
    }));
    try {
      const res = await buabotApi.startDesktop(id, options);
      set((state) => ({
        bots: state.bots.map((bot) => (bot.id === id ? { ...bot, liveDesktop: res.desktop } : bot)),
      }));
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error) });
      throw error;
    } finally {
      set((state) => ({
        desktopBusyBotIds: { ...state.desktopBusyBotIds, [id]: false },
      }));
    }
  },

  stopDesktop: async (id) => {
    set((state) => ({
      desktopBusyBotIds: { ...state.desktopBusyBotIds, [id]: true },
      error: null,
    }));
    try {
      await buabotApi.stopDesktop(id);
      set((state) => ({
        bots: state.bots.map((bot) => (bot.id === id ? { ...bot, liveDesktop: null } : bot)),
      }));
    } finally {
      set((state) => ({
        desktopBusyBotIds: { ...state.desktopBusyBotIds, [id]: false },
      }));
    }
  },

  refreshBotDesktop: async (id) => {
    try {
      const res = await buabotApi.getDesktop(id);
      set((state) => ({
        bots: state.bots.map((bot) => (bot.id === id ? { ...bot, liveDesktop: res.desktop } : bot)),
      }));
    } catch {
      // Ignore transient poll failure.
    }
  },
}));
