import { HttpClient, HttpClientRequest } from "effect/http";
import { stringifyJson } from "./jsonCodec.ts";
import { desktopReply } from "./desktopReply.ts";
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
  const client = yield* HttpClient.HttpClient;
  const run = Effect.runPromiseWith(yield* Effect.context<never>());
  const windows = new Map<string, { port: number; token: string; close: () => Promise<void> }>();
  const phones = new Map<string, { stop: () => void; key: string; status: string; code: string }>();
  const disconnect = async (id: string) => {
    const browser = windows.get(id);
    windows.delete(id);
    await browser?.close();
  };
  const unlink = (id: string) => {
    phones.get(id)?.stop();
    phones.delete(id);
  };
  yield* Scope.addFinalizer(
    scope,
    Effect.gen(function* () {
      for (const id of phones.keys()) unlink(id);
      yield* Effect.forEach([...windows.keys()], (id) => Effect.promise(() => disconnect(id)), {
        concurrency: 4,
        discard: true,
      });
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
      commandId: CommandId.make(
        Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("hex"),
      ),
      messageId: MessageId.make(
        Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("hex"),
      ),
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
      stop: (): void => {},
      key,
      status: "Connecting",
      code: Buffer.from(crypto.getRandomValues(new Uint8Array(16)))
        .toString("hex")
        .slice(0, 8),
    };
    phones.set(bot.id, phone);
    const task = Effect.promise(async (signal) => {
      try {
        await listenWhatsApp({
          key,
          signal,
          code: phone.code,
          status: (s) => {
            phone.status = s;
          },
          answer: (text) => run(ask(bot, text), { signal }),
          delay: (ms) => run(Effect.sleep(ms), { signal }),
        });
      } catch {
        phone.status = "Disconnected. Check the key and agent chat.";
        phone.key = "";
      }
    });
    const fiber = yield* Effect.forkIn(task, scope);
    phone.stop = () => fiber.interruptUnsafe();
    return true;
  });

  return {
    unlink,
    connectPhone,
    ask,
    recall: Effect.fn("BrowserConnections.recall")(function* (bot: BotRecord, params: unknown) {
      if (!bot.linkedThreadId || !bot.linkedProjectId) return { error: "No linked bot chat." };
      const threadId = ThreadId.make(bot.linkedThreadId);
      const shell = yield* threads.getThreadShell(threadId);
      if (!shell || shell.deletedAt !== null || shell.projectId !== bot.linkedProjectId)
        return { error: "Bot chat unavailable." };
      const { messages } = yield* threads.getThreadRecords(threadId, ["messages"]);
      const requests = messages.filter(
        (m) =>
          m.role === "user" &&
          m.threadId === threadId &&
          !m.notification &&
          !m.workflowScript &&
          !m.senderThreadId &&
          !m.idleCompaction &&
          m.text,
      );
      const input = params && typeof params === "object" ? params : {};
      if ("id" in input) {
        const found = requests.find((m) => m.id === input.id);
        if (!found) return { error: "Message not found in this chat." };
        const offset =
          "offset" in input &&
          typeof input.offset === "number" &&
          Number.isSafeInteger(input.offset) &&
          input.offset >= 0
            ? input.offset
            : 0;
        return {
          value: {
            id: found.id,
            text: found.text.slice(offset, offset + 6000),
            nextOffset: found.text.length > offset + 6000 ? offset + 6000 : null,
          },
        };
      }
      const query =
        "query" in input && typeof input.query === "string" ? input.query.toLowerCase() : "";
      const matches = requests.toReversed().filter((m) => m.text.toLowerCase().includes(query));
      return {
        value: {
          total: matches.length,
          matches: matches.slice(0, 8).map((m) => {
            const start = Math.max(0, m.text.toLowerCase().indexOf(query) - 80);
            return { id: m.id, length: m.text.length, excerpt: m.text.slice(start, start + 320) };
          }),
        },
      };
    }),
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
      const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex");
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
        const body = yield* stringifyJson(call);
        const req = HttpClientRequest.post("http://127.0.0.1:" + personal.port + "/command").pipe(
          HttpClientRequest.setHeader("authorization", "Bearer " + personal.token),
          HttpClientRequest.bodyText(body, "application/json"),
        );
        const value = yield* client.execute(req).pipe(
          Effect.flatMap((res) => res.json),
          Effect.orElseSucceed(() => null),
        );
        return (value as Reply | null) ?? { error: "Reconnect Chrome." };
      }
      const session = bot.desktop.sessionName;
      if (!/^buabot-[a-z0-9-]+$/.test(session)) return { error: "Invalid desktop" } as Reply;
      const direct = yield* agui.openbuaCommand(session, call, bot.id);
      if (direct.ok && direct.data) {
        return direct.data as Reply;
      }
      if (direct.status !== 404) {
        return (direct.data as Reply | null) ?? { error: direct.error || "Browser unavailable." };
      }
      const encoded = Buffer.from(yield* stringifyJson(call)).toString("base64url");
      const res = yield* agui.execInGui(session, {
        command: "node ~/.agent-gui-terminal/openbua/desktop.mjs " + session + " call " + encoded,
        timeout: 56,
        agentId: bot.id,
      });
      return yield* desktopReply(res);
    }),
  };
});
