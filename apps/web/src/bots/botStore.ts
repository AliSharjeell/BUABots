import { create } from "zustand";
import { buabotApi, type AguiResources, type BotRecord, type CreateBotPayload } from "./types";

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
  desktopBusyBotIds: Record<string, boolean>;
  sendingBotIds: Record<string, boolean>;

  refreshBots: (silent?: boolean) => Promise<void>;
  selectBot: (id: string | null) => void;
  openCreator: (editingBotId?: string | null) => void;
  closeCreator: () => void;
  createBot: (payload: CreateBotPayload) => Promise<BotRecord>;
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
  startDesktop: (id: string) => Promise<void>;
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
    set({ selectedBotId: id });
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

  startDesktop: async (id) => {
    set((state) => ({
      desktopBusyBotIds: { ...state.desktopBusyBotIds, [id]: true },
      error: null,
    }));
    try {
      const res = await buabotApi.startDesktop(id);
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
