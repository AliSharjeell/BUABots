import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http";
import { ChildProcessSpawner } from "effect/process";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";

import { makeAguiBridge } from "./AguiBridge.ts";
import { desktopReply } from "./desktopReply.ts";

describe("OpenBUA desktop responses", () => {
  it.effect(
    "distinguishes a missing desktop from a disconnected extension and a rejected lease",
    () =>
      Effect.gen(function* () {
        const reply = (status: number, data: Record<string, unknown> | null) =>
          desktopReply({ ok: status === 200, status, data });
        expect((yield* reply(404, null)).error).toMatch(/start/i);
        expect((yield* reply(409, null)).error).toMatch(/another agent/i);
        expect((yield* reply(200, { stdout: '{"error":"Pinned tab closed"}' })).error).toBe(
          "Pinned tab closed",
        );
        expect((yield* reply(200, { stdout: "", stderr: "ENOENT: desktop.json" })).error).toMatch(
          /running/,
        );
        expect((yield* reply(200, { truncated: true, stdout: "broken" })).error).toMatch(/large/);
        expect((yield* reply(200, { stdout: '{"value":{"recording":false}}' })).value).toEqual({
          recording: false,
        });
      }),
  );
});

describe("AguiBridge.ensureDaemon", () => {
  it.effect("boots agui-daemon via ChildProcessSpawner when initially unreachable", () =>
    Effect.gen(function* () {
      let daemonRunning = false;
      let bootCalls = 0;

      const fakeHttp = HttpClient.make((request) =>
        Effect.suspend(() => {
          if (!daemonRunning) {
            return Effect.fail(
              new HttpClientError.HttpClientError({
                reason: new HttpClientError.TransportError({
                  request,
                  cause: new Error("ECONNREFUSED"),
                }),
              }),
            );
          }
          return Effect.succeed(
            HttpClientResponse.fromWeb(
              request,
              new Response(JSON.stringify({ ok: true }), {
                status: 200,
                headers: { "content-type": "application/json" },
              }),
            ),
          );
        }),
      );

      const fakeSpawner = ChildProcessSpawner.make(() => {
        bootCalls += 1;
        daemonRunning = true;
        return Effect.succeed(
          ChildProcessSpawner.makeHandle({
            pid: ChildProcessSpawner.ProcessId(42),
            exitCode: Effect.succeed(ChildProcessSpawner.ExitCode(0)),
            exitStatus: Effect.succeed({ _tag: "Exited", code: ChildProcessSpawner.ExitCode(0) }),
            isRunning: Effect.succeed(false),
            kill: () => Effect.void,
            unref: Effect.succeed(Effect.void),
            stdin: Sink.drain,
            stdout: Stream.empty,
            stderr: Stream.empty,
            all: Stream.empty,
            getInputFd: () => Sink.drain,
            getOutputFd: () => Stream.empty,
          }),
        );
      });

      const bridge = yield* makeAguiBridge("http://127.0.0.1:7800").pipe(
        Effect.provide(
          Layer.mergeAll(
            NodeServices.layer,
            Layer.succeed(HttpClient.HttpClient, fakeHttp),
            Layer.succeed(ChildProcessSpawner.ChildProcessSpawner, fakeSpawner),
          ),
        ),
      );

      yield* bridge.listPlatforms();
      expect(bootCalls).toBe(0);

      const ok = yield* bridge.ensureDaemon();
      expect(ok).toBe(true);
      expect(bootCalls).toBe(1);
    }),
  );
});
