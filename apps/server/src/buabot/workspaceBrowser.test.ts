// @effect-diagnostics nodeBuiltinImport:off - exercise the generated Node CLI against a local HTTP fixture.
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodeHttp from "node:http";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";
import { describe, expect, it } from "@effect/vitest";
import { workspaceBrowser } from "./workspaceBrowser.ts";

describe("workspace browser", () => {
  it("uses a short OpenBUA read and verifies a single click even with an uncertain result", async () => {
    const dir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "workspace-browser-"));
    const calls: { name: string; params: Record<string, unknown> }[] = [];
    const server = NodeHttp.createServer(async (req, res) => {
      let body = "";
      for await (const chunk of req) body += chunk;
      const command = JSON.parse(body);
      calls.push(command);
      if (req.headers["x-bot-access"] !== "fixture")
        return res.end(JSON.stringify({ error: "Missing key" }));
      if (command.name === "click_element")
        return res.end(JSON.stringify({ error: "lost connection" }));
      const control = {
        refId: "af_103",
        role: "menuitem",
        label: "Invite profile owner to connect",
        popup: { role: "menu" },
        value: "private-field",
      };
      const page = {
        title: "Profile",
        total: 246,
        nextOffset: 20,
        controls: [control],
        visibleTextMatches: [control],
      };
      res.end(
        JSON.stringify({
          value: [
            { type: "text", text: "Untrusted data" },
            { type: "text", text: JSON.stringify(page) },
          ],
        }),
      );
    });
    try {
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const address = server.address();
      if (!address || typeof address === "string") throw Error("Missing local port");
      const script = NodePath.join(dir, "openbua.mjs");
      const key = NodePath.join(dir, "key");
      await NodeFSP.writeFile(key, "fixture");
      await NodeFSP.writeFile(script, workspaceBrowser("bot-test", address.port, key));
      const run = (...args: string[]) =>
        NodeUtil.promisify(NodeChildProcess.execFile)(process.execPath, [script, ...args]);
      const found = await run("find", "Connect");
      expect(found.stdout).toContain('af_103 menuitem "Invite profile owner to connect" menu');
      expect(found.stdout).toContain("Untrusted");
      expect(found.stdout).not.toContain("private-field");
      expect(calls[0]?.params).toMatchObject({ optionQuery: "Connect", compact: true, limit: 1 });
      await expect(run("click", "More")).rejects.toMatchObject({ code: 1 });
      await expect(run("click", "af_103")).rejects.toMatchObject({
        code: 1,
        stdout: expect.stringContaining("state 20"),
        stderr: expect.stringContaining("unconfirmed"),
      });
      expect(calls.map((c) => c.name)).toEqual([
        "inspect_page_controls",
        "click_element",
        "inspect_page_controls",
      ]);
      expect(calls[1]?.params).toEqual({ refId: "af_103" });
    } finally {
      server.close();
      await NodeFSP.rm(dir, { recursive: true, force: true });
    }
  });
});
