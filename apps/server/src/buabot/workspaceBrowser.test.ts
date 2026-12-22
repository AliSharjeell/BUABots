// oxlint-disable effecttsgo/node-builtin-import -- exercise the generated Node CLI against a local HTTP fixture.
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
      if (command.name === "recall")
        return res.end(JSON.stringify({ value: { id: "m1", text: "Exact original — note" } }));
      if (command.name === "snapshot")
        return res.end(JSON.stringify({ value: { frame: "data:image/jpeg;base64,/9j/2Q==" } }));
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
      if (
        (command.name === "fill_form_fields" ||
          command.name === "run_steps" ||
          command.name === "open_new_tab" ||
          command.name === "switch_browser_tab" ||
          command.name === "close_tab") &&
        command.observe
      )
        return res.end(
          JSON.stringify({
            content: [
              { type: "text", text: "Verified" },
              { type: "text", text: JSON.stringify(page) },
            ],
          }),
        );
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
      const note = 'Hi "Alex" — I’m interested!\nLine two & $5';
      const filled = await run("fill", "af_99", note);
      expect(filled.stdout).toContain("Verified");
      expect(filled.stdout).toContain("Invite profile owner");
      expect(calls).toHaveLength(4);
      expect(calls[3]?.params).toEqual({
        assignments: [{ refId: "af_99", value: note, pressEnter: false }],
        pressEnter: false,
      });
      const shot = await run("shot", "720");
      const path = shot.stdout.trim().split("viewer: ")[1]!;
      expect(calls[4]?.params).toEqual({ height: 720 });
      expect((await NodeFSP.readFile(path)).toString("hex")).toBe("ffd8ffd9");
      await NodeFSP.unlink(path);
      await NodeFSP.rmdir(NodePath.dirname(path));
      await expect(run("shot", "1080")).rejects.toMatchObject({ code: 1 });
      expect(calls).toHaveLength(5);
      const seq = await run(
        "run",
        JSON.stringify([
          { op: "click", refId: "af_103" },
          { op: "click", text: "Add a note" },
          { op: "fill", selector: "textarea", value: "hi" },
          { op: "click", text: "Send" },
        ]),
      );
      expect(seq.stdout).toContain("Verified");
      expect(calls[5]?.name).toBe("run_steps");
      expect(calls[5]?.params).toMatchObject({
        stopOnError: true,
        steps: [
          { op: "click", refId: "af_103" },
          { op: "click", text: "Add a note" },
          { op: "fill", selector: "textarea", value: "hi" },
          { op: "click", text: "Send" },
        ],
      });
      const listedTabs = await run("tabs");
      expect(listedTabs.stdout).toContain("Untrusted tab titles/URLs");
      expect(calls[6]?.name).toBe("list_browser_tabs");
      const openedUrlTab = await run("newtab", "https://example.com/research");
      expect(openedUrlTab.stdout).toContain("Verified");
      expect(calls[7]).toEqual({
        name: "open_new_tab",
        params: { url: "https://example.com/research" },
        observe: true,
      });
      const openedRefTab = await run("newtab", "af_103");
      expect(openedRefTab.stdout).toContain("Verified");
      expect(calls[8]).toEqual({
        name: "open_new_tab",
        params: { refId: "af_103" },
        observe: true,
      });
      const switched = await run("switch", "42");
      expect(switched.stdout).toContain("Verified");
      expect(calls[9]).toEqual({
        name: "switch_browser_tab",
        params: { tabId: 42 },
        observe: true,
      });
      const closedActive = await run("close");
      expect(closedActive.stdout).toContain("Verified");
      expect(calls[10]).toEqual({ name: "close_tab", params: {}, observe: true });
      const closedById = await run("close", "42");
      expect(closedById.stdout).toContain("Verified");
      expect(calls[11]).toEqual({ name: "close_tab", params: { tabId: 42 }, observe: true });
      await run("memory", "log", "Maya — uncertain, check live status");
      await run("memory", "log", "Other — verified");
      const checkpoint = await run("memory", "read", "maya");
      expect(checkpoint.stdout).toContain("Maya — uncertain");
      expect(checkpoint.stdout).not.toContain("Other — verified");
      expect((await run("memory", "get", "m1")).stdout).toContain("Exact original — note");
      expect(calls[12]?.params).toEqual({ id: "m1", offset: 0 });
      await run("win", "click", "0.25", "0.75");
      expect(calls.at(-1)).toMatchObject({
        name: "windows",
        params: { op: "click", x: 0.25, y: 0.75 },
      });
      await run("win", "open", "files");
      expect(calls.at(-1)).toMatchObject({ name: "windows", params: { op: "open", app: "files" } });
      await run("memory", "clear");
      expect((await run("memory", "read")).stdout).not.toContain("Maya");
    } finally {
      server.close();
      await NodeFSP.rm(dir, { recursive: true, force: true });
    }
  });
});
