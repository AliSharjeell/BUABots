import * as NodeCrypto from "node:crypto";
import { CommandId, MessageId, ThreadId } from "@t3tools/contracts";
import { subagentResultForRun } from "@t3tools/provider-core/server/subagentProjection";
import * as Effect from "effect/Effect";
import * as Scope from "effect/Scope";
import { createRelay } from "../../../../services/openbua/relay.mjs";
import { ThreadManagementService } from "../orchestration-v2/ThreadManagementService.ts";
import type { BotRecord } from "./BuabotStore.ts";
import type { AguiBridgeHandle } from "./AguiBridge.ts";
import { listenWhatsApp } from "./whatsapp.ts";

type BrowserCall = { op: string; args?: Record<string, unknown> };
type Reply = { value?: unknown; error?: string };

export const makeConnections = Effect.fn("BrowserConnections.make")(function* () {
  const threads = yield* ThreadManagementService;
  const scope = yield* Scope.Scope;
  const windows = new Map<string, { port: number; token: string; close: () => Promise<void> }>();
  const phones = new Map<
    string,
    { controller: AbortController; key: string; status: string; code: string }
  >();
  const disconnect = async (id: string) => {
    const browser = windows.get(id);
    windows.delete(id);
    await browser?.close();
  };
  const unlink = (id: string) => {
    phones.get(id)?.controller.abort();
    phones.delete(id);
  };
  yield* Scope.addFinalizer(
    scope,
    Effect.promise(async () => {
      for (const id of phones.keys()) unlink(id);
      await Promise.all([...windows.keys()].map(disconnect));
    }),
  );

  const ask = Effect.fn("BrowserConnections.ask")(function* (bot: BotRecord, text: string) {
    if (!bot.linkedThreadId || !bot.linkedProjectId)
      return "Open this bot in BUABots to finish setup.";
    const threadId = ThreadId.make(bot.linkedThreadId);
    const shell = yield* threads.getThreadShell(threadId);
    if (!shell || shell.projectId !== bot.linkedProjectId || shell.deletedAt !== null)
      return "Reconnect the bot workspace.";
    const projectId = shell.projectId;
    const sent = yield* threads.sendToThread({
      threadId,
      projectId,
      commandId: CommandId.make(NodeCrypto.randomUUID()),
      messageId: MessageId.make(NodeCrypto.randomUUID()),
      mode: "queue",
      text,
      attachments: [],
      createdBy: "system",
      creationSource: "server",
    });
    const { run, timedOut } = yield* threads.waitForThread({
      threadId,
      projectId,
      runId: sent.run.id,
      timeoutMs: 300000,
    });
    if (timedOut) return "Still working. Check this bot in BUABots for the result.";
    if (!run || run.status !== "completed")
      return "I could not complete the task. Check the bot chat.";
    const records = yield* threads.getThreadRecords(
      threadId,
      ["messages", "turnItems", "providerTurns"],
      { runIds: [run.id] },
    );
    return subagentResultForRun(records, run).text;
  });

  const connectPhone = Effect.fn("BrowserConnections.connectPhone")(function* (
    bot: BotRecord,
    key: string,
  ) {
    if (!key || !bot.linkedThreadId || [...phones.values()].some((p) => p.key === key))
      return false;
    unlink(bot.id);
    const phone = {
      controller: new AbortController(),
      key,
      status: "Connecting",
      code: NodeCrypto.randomBytes(5).toString("hex"),
    };
    phones.set(bot.id, phone);
    const signal = phone.controller.signal;
    const task = Effect.promise(async () => {
      try {
        await listenWhatsApp({
          key,
          signal,
          code: phone.code,
          status: (s) => {
            phone.status = s;
          },
          answer: (text) => Effect.runPromise(ask(bot, text), { signal }),
        });
      } catch {
        phone.status = "Disconnected. Check the key and agent chat.";
        phone.key = "";
      }
    });
    yield* Effect.forkIn(task, scope);
    return true;
  });

  return {
    unlink,
    connectPhone,
    ask,
    disconnect: (id: string) => Effect.promise(() => disconnect(id)),
    status: (id: string) => {
      const phone = phones.get(id);
      return {
        personal: windows.has(id),
        phone: phone?.status,
        challenge:
          phone?.key && !["Connected", "Working"].includes(phone.status) ? phone.code : undefined,
      };
    },
    pair: Effect.fn("BrowserConnections.pair")(function* (id: string) {
      yield* Effect.promise(() => disconnect(id));
      const token = NodeCrypto.randomBytes(32).toString("hex");
      const relay = createRelay({ token });
      const port = yield* Effect.promise(relay.listen);
      windows.set(id, { port, token, close: relay.close });
      return port + ":" + token + ":" + id;
    }),
    call: Effect.fn("BrowserConnections.call")(function* (
      bot: BotRecord,
      agui: AguiBridgeHandle,
      call: BrowserCall,
    ) {
      const personal = windows.get(bot.id);
      if (personal) {
        return yield* Effect.tryPromise({
          try: async (signal) => {
            const res = await fetch("http://127.0.0.1:" + personal.port + "/command", {
              method: "POST",
              signal,
              redirect: "error",
              headers: { authorization: "Bearer " + personal.token },
              body: JSON.stringify(call),
            });
            return (await res.json()) as Reply;
          },
          catch: () => new Error("Browser disconnected"),
        }).pipe(Effect.orElseSucceed((): Reply => ({ error: "Reconnect Chrome." })));
      }
      const session = bot.desktop.sessionName;
      if (!/^buabot-[a-z0-9-]+$/.test(session)) return { error: "Invalid desktop" } as Reply;
      const encoded = Buffer.from(JSON.stringify(call)).toString("base64url");
      const res = yield* agui.execInGui(session, {
        command: "node ~/.agent-gui-terminal/openbua/desktop.mjs " + session + " call " + encoded,
        timeout: 50,
      });
      const stdout = res.data?.stdout;
      try {
        if (typeof stdout === "string" && stdout.trim()) return JSON.parse(stdout) as Reply;
      } catch {}
      return {
        error: "Start your mini-desktop with OpenBUA installed or connect Chrome.",
      } as Reply;
    }),
  };
});
