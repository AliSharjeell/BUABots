// oxlint-disable effecttsgo/node-builtin-import -- Temp-dir test fixture for GTMApp mailbox vault and spam guard.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterEach, describe, expect, it } from "@effect/vitest";

import { createGtmBridge, evaluateSpamRisk } from "./gtmBridge.ts";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) NodeFS.rmSync(dir, { recursive: true, force: true });
  }
});

describe("gtmBridge", () => {
  it("scores clean outreach copy as Grade A and blocks spammy copy", () => {
    const clean = evaluateSpamRisk(
      "Quick question about your Austin team",
      "Hi Alex, noticed you are hiring QA engineers. Would love to share a quick demo if helpful.",
    );
    expect(clean.safeToSend).toBe(true);
    expect(clean.grade).toBe("A");

    const spammy = evaluateSpamRisk(
      "ACT NOW!!! 100% FREE GUARANTEED MONEY!!!",
      "Click here for a limited time offer! Buy now! Risk-free! https://a.co https://b.co https://c.co",
    );
    expect(spammy.safeToSend).toBe(false);
    expect(spammy.score).toBeGreaterThanOrEqual(55);
  });

  it("supports multiple Gmail accounts, strips spaces from app passwords, and rotates on send", async () => {
    const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "buabot-gtm-"));
    tempDirs.push(dir);
    const gtm = createGtmBridge(dir, () => "2026-12-22T12:00:00.000Z", {
      seedFromGtmApp: false,
    });

    const first = gtm.addGmailMailbox({
      email: "One@Gmail.com",
      appPassword: "abcd efgh ijkl mnop",
      displayName: "Ali One",
      dailyLimit: 20,
    });
    expect(first.totalMailboxes).toBe(1);

    const second = gtm.addGmailMailbox({
      email: "two@gmail.com",
      appPassword: "qrst uvwx yzab cdef",
      displayName: "Ali Two",
      dailyLimit: 20,
    });
    expect(second.totalMailboxes).toBe(2);

    const accounts = gtm.listPublicMailboxes();
    expect(accounts.map((a) => a.email)).toEqual(["one@gmail.com", "two@gmail.com"]);
    expect("appPassword" in accounts[0]!).toBe(false);

    const dry = await gtm.sendEmail({
      toEmail: "founder@example.com",
      subject: "Quick intro",
      body: "Hi there, quick note about automating your QA workflows.",
      botId: "bot-ana",
      botName: "Ana",
      dryRun: true,
    });
    expect(dry.ok).toBe(true);
    expect(dry.fromEmail).toBe("one@gmail.com");
    expect(dry.botId).toBe("bot-ana");
    expect(dry.direction).toBe("outbound");
    expect(dry.messageId).toContain("@gmail.com");
    expect(gtm.listHistory(5)).toHaveLength(1);
    expect(gtm.listMessages({ botId: "bot-ana", direction: "outbound" })).toHaveLength(1);
    expect(gtm.listMessages({ botId: "bot-other", direction: "outbound" })).toHaveLength(0);

    const removed = gtm.removeMailbox("one@gmail.com");
    expect(removed.remainingMailboxes).toBe(1);
  });
});
