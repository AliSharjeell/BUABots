// oxlint-disable-next-line effecttsgo/node-builtin-import -- Long-lived duplex JSON lines require independent stdin writes without closing the pipe.
import * as NodeChildProcess from "node:child_process";
import * as NodeOS from "node:os";
import * as NodeReadline from "node:readline";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import type { BotRecord } from "./BuabotStore.ts";

type Reply = { value?: { frame?: string }; error?: string };
const failed = (error: string): Reply => ({ error });

function worker(python: string, file: string, onExit: () => void) {
  const child = NodeChildProcess.spawn(python, ["-I", "-u", "-X", "utf8", file], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "ignore"],
  });
  let pending: ((reply: Reply) => void) | undefined;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    onExit();
    child.stdin.end();
    pending?.(failed("Windows driver stopped. Check the window before retrying."));
  };
  child.once("error", close);
  child.once("exit", close);
  child.stdin.on("error", close);
  NodeReadline.createInterface({ input: child.stdout }).on("line", (line) => {
    try {
      pending?.(JSON.parse(line) as Reply);
    } catch {
      close();
    }
  });
  const write = (command: unknown) =>
    new Promise<Reply>((done) => {
      if (closed || pending) {
        done(failed("Windows driver busy or closed"));
        return;
      }
      // oxlint-disable-next-line effecttsgo/global-timers -- The pending callback owns the pipe deadline even if the caller disconnects.
      const timer = setTimeout(close, 12000);
      pending = (reply) => {
        clearTimeout(timer);
        pending = undefined;
        done(reply);
      };
      child.stdin.write(JSON.stringify(command) + "\n");
    });
  let tail = Promise.resolve();
  let count = 0;
  const state = { send, close, paused: false, ready: false };
  function send(command: unknown) {
    if (count >= 3) return Promise.resolve(failed("Windows driver busy"));
    count++;
    const next = tail.then(() => (state.paused ? failed("User has control") : write(command)));
    tail = next.then(() => {
      count--;
    });
    return next;
  }
  return state;
}

export const makeWindowsSpaces = Effect.fn("WindowsSpaces.make")(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const platform = yield* HostProcess.Platform;
  const root = path.join(NodeOS.homedir(), ".agent-gui-terminal");
  const python = path.join(root, "win-venv", "Scripts", "python.exe");
  const module = "src/agent_gui_terminal/windows_space.py";
  const source = path.resolve(
    import.meta.dirname,
    "../../../../services/agent-gui-terminal",
    module,
  );
  const exists = (p: string) => fs.exists(p).pipe(Effect.orElseSucceed(() => false));
  const file = (yield* exists(source)) ? source : path.join(root, "src", module);
  const available = platform === "win32" && (yield* exists(python)) && (yield* exists(file));
  const spaces = new Map<string, ReturnType<typeof worker>>();
  const current = (bot: BotRecord) => {
    const space = spaces.get(bot.id);
    return space?.ready
      ? {
          name: bot.desktop.sessionName,
          os_platform: "windows-native",
          status: "running",
          human_needed: space.paused,
        }
      : null;
  };
  let launching = false;
  async function run(bot: BotRecord, command: unknown): Promise<Reply> {
    if (!command || typeof command !== "object" || !("op" in command))
      return failed("Missing Windows action");
    const op = command.op;
    let space = spaces.get(bot.id);
    if (op === "stop") {
      space?.close();
      return { value: {} };
    }
    if (op === "start" && space) return space.ready ? { value: {} } : failed("Still starting");
    if (op === "start" || op === "open") {
      if (launching) return failed("Another window is starting. Wait for it to finish.");
      launching = true;
      try {
        if (op === "start") {
          if (!available)
            return failed("Windows host mode requires agui for Windows with windows_space.py.");
          space = worker(python, file, () => spaces.delete(bot.id));
          spaces.set(bot.id, space);
          command = { op: "open", app: "default", url: bot.desktop.defaultUrl };
        }
        if (!space || space.paused) return failed("Start or resume Windows first");
        const result = await space.send(command);
        if (op === "start") {
          if (result.error) space.close();
          else space.ready = true;
        }
        return result;
      } catch (error) {
        return failed(String(error));
      } finally {
        launching = false;
      }
    }
    if (!space?.ready) return failed("Start Windows first");
    if (op === "pause" || op === "resume") {
      space.paused = op === "pause";
      return { value: {} };
    }
    if (space.paused) return failed("User has control");
    return space.send(command);
  }
  return {
    current,
    run,
    close: () => {
      for (const space of spaces.values()) space.close();
    },
  };
});
