export function createRelay(options: { token: string; port?: number; pollWaitMs?: number }): {
  listen: () => Promise<number>;
  close: () => Promise<void>;
};
