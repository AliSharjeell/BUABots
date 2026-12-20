import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem";
import * as NodePath from "@effect/platform-node/NodePath";

import { makeBuabotStore, slugifyBotSession } from "./BuabotStore.ts";

const TestLayer = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer);

describe("BuabotStore", () => {
  it("slugifies bot session names deterministically", () => {
    expect(slugifyBotSession("Atlas Prime!", "bot-123456")).toBe("buabot-atlas-prime-123456");
    expect(slugifyBotSession("   ", "bot-abcdef")).toBe("buabot-bot-abcdef");
  });

  it.effect("keeps browser credentials outside workspaces and revokes deleted bots", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped({ prefix: "openbua-test-" });
      const store = yield* makeBuabotStore(root, 19876);
      const [atlas, pixel] = yield* store.list();
      const key = yield* fs.readFileString(root + "/" + atlas!.id + ".browser-key");
      expect(store.canDrive(atlas!.id, key)).toBe(true);
      expect(store.canDrive(pixel!.id, key)).toBe(false);
      expect(store.canDrive(atlas!.id, undefined)).toBe(false);
      const cli = yield* fs.readFileString(atlas!.workspacePath + "/openbua.mjs");
      expect(cli).not.toContain(key);
      yield* store.remove(atlas!.id);
      expect(store.canDrive(atlas!.id, key)).toBe(false);
      expect(yield* fs.exists(root + "/" + atlas!.id + ".browser-key")).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("seeds starter bots and persists create, update, message, and delete", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const tempDir = yield* fs.makeTempDirectoryScoped({ prefix: "buabot-store-test-" });
      const store = yield* makeBuabotStore(tempDir);

      const initial = yield* store.list();
      expect(initial.map((b) => b.name)).toEqual(["Atlas", "Pixel"]);
      expect(initial.every((b) => b.messages.length === 0)).toBe(true);

      const created = yield* store.create({
        name: "Nova",
        role: "Research Bot",
        avatar: { presetId: "ghost", color: "#8b5cf6", material: "glass", depth: 9, mood: "happy" },
        desktop: { defaultUrl: "https://example.com", lite: true },
      });
      expect(created.name).toBe("Nova");
      expect(created.avatar.material).toBe("glass");
      expect(created.desktop.lite).toBe(true);
      expect(created.messages).toEqual([]);

      const updated = yield* store.update(created.id, { role: "Browser QA", status: "working" });
      expect(updated?.role).toBe("Browser QA");
      expect(updated?.status).toBe("working");

      const withMsg = yield* store.appendMessage(created.id, {
        role: "user",
        content: "/shot",
      });
      expect(withMsg?.messages.at(-1)?.content).toBe("/shot");

      // Reload from disk with a fresh store instance to verify persistence.
      const reloadedStore = yield* makeBuabotStore(tempDir);
      const reloaded = yield* reloadedStore.get(created.id);
      expect(reloaded?.name).toBe("Nova");
      expect(reloaded?.role).toBe("Browser QA");
      expect(reloaded?.messages.at(-1)?.content).toBe("/shot");

      const agentsGuide = yield* fs.readFileString(`${reloaded!.workspacePath}/AGENTS.md`);
      expect(agentsGuide).toContain("Realtime Visual Computer-Use Loop");
      expect(agentsGuide).toContain("node openbua.mjs find Connect");
      expect(agentsGuide).toContain("node openbua.mjs run");
      expect(agentsGuide).toContain("node openbua.mjs newtab");
      expect(agentsGuide).toContain("node openbua.mjs switch TAB_ID");
      expect(agentsGuide).toContain("NEVER stop after a small batch");
      expect(agentsGuide).toContain("--- screen ui ---");
      expect(agentsGuide).toContain(`agui browser-state ${created.desktop.sessionName}`);
      expect(agentsGuide).toContain("node openbua.mjs click REF");

      const removed = yield* reloadedStore.remove(created.id);
      expect(removed?.id).toBe(created.id);
      expect(yield* reloadedStore.get(created.id)).toBeNull();
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("persists macOS WSM osPlatform and bound mobile device instructions in AGENTS.md", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const tempDir = yield* fs.makeTempDirectoryScoped({ prefix: "buabot-macos-test-" });
      const store = yield* makeBuabotStore(tempDir);

      const created = yield* store.create({
        name: "iOS QA",
        role: "Mobile & macOS Tester",
        avatar: { presetId: "robot", color: "#06b6d4", material: "glass", depth: 7, mood: "happy" },
        desktop: {
          osPlatform: "macos-wsm",
          sshHost: "127.0.0.1",
          sshPort: 2222,
          sshUser: "wsm",
          deviceTarget: {
            id: "emulator-5554",
            platform: "android",
            kind: "emulator",
            name: "buabot lite android",
            serial: "emulator-5554",
            harness: "adb-uiautomator",
          },
        },
      });

      expect(created.desktop.osPlatform).toBe("macos-wsm");
      expect(created.desktop.sshPort).toBe(2222);
      expect(created.desktop.deviceTarget?.serial).toBe("emulator-5554");

      const guide = yield* fs.readFileString(`${created.workspacePath}/AGENTS.md`);
      expect(guide).toContain("macOS & iOS App Testing");
      expect(guide).toContain("macOS (WSM on Windows)");
      expect(guide).toContain("Bound Mobile Device");
      expect(guide).toContain("agui device-state emulator-5554");
    }).pipe(Effect.provide(TestLayer)),
  );
});
