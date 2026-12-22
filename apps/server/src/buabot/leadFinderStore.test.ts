// oxlint-disable effecttsgo/node-builtin-import -- Temp fixture directory setup for Lead Finder persistence tests.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterEach, describe, expect, it } from "@effect/vitest";

import {
  buildCsvFromLeads,
  createLeadFinderStore,
  extractVerdictString,
  parseLeadPrompt,
} from "./leadFinderStore.ts";

const tempDirs: string[] = [];

function makeTempDir() {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "buabot-leads-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    NodeFS.rmSync(dir, { recursive: true, force: true });
  }
});

describe("leadFinderStore", () => {
  it("parses natural lead prompts with counts, industries, and region shortcuts", () => {
    expect(parseLeadPrompt("find 500 investors in SF")).toEqual({
      industry: "investors",
      region: "San Francisco",
      targetCount: 500,
      suggestedTitle: "San Francisco Investors",
    });

    expect(parseLeadPrompt("get me 40 freight brokers in Texas with verified emails")).toEqual({
      industry: "freight brokers",
      region: "Texas",
      targetCount: 40,
      suggestedTitle: "Texas Freight Brokers",
    });

    expect(parseLeadPrompt("SaaS founders in NYC")).toEqual({
      industry: "SaaS founders",
      region: "New York",
      targetCount: 25,
      suggestedTitle: "New York Saas Founders",
    });
  });

  it("streams chunked discovery results with phones, deduplicates domains, and shares CSV to a bot", async () => {
    const dir = makeTempDir();
    const botWorkspace = makeTempDir();
    let batchNum = 0;

    const store = createLeadFinderStore(dir, () => "2026-12-22T12:00:00.000Z", {
      runBatch: async ({ existingDomains }) => {
        batchNum += 1;
        if (batchNum === 1) {
          return [
            {
              company: "Sequoia Seed",
              domain: "sequoiaseed.example",
              contact_name: "Maya Lin",
              contact_title: "Partner",
              email: "maya@sequoiaseed.example",
              verdict: { verdict: "SEND" },
              icp_score: 92,
            },
            {
              company: "Bay Ventures",
              domain: "bayventures.example",
              contact_name: "Alex Chen",
              contact_title: "Principal",
              email: "alex@bayventures.example",
              verdict: { verdict: "PLAUSIBLE" },
              icp_score: 85,
            },
          ];
        }
        if (batchNum === 2) {
          expect(existingDomains).toContain("sequoiaseed.example");
          return [
            {
              company: "Sequoia Seed",
              domain: "sequoiaseed.example",
              contact_name: "Duplicate",
              email: "maya@sequoiaseed.example",
              verdict: { verdict: "SEND" },
            },
            {
              company: "Golden Gate Capital",
              domain: "ggcap.example",
              contact_name: "Priya Rao",
              contact_title: "Managing Director",
              email: "priya@ggcap.example",
              verdict: { verdict: "SEND" },
              icp_score: 88,
            },
          ];
        }
        return [];
      },
      scrapePhones: async (domains) => {
        const out: Record<string, string> = {};
        for (const d of domains) {
          if (d === "sequoiaseed.example") out[d] = "(415) 555-0199";
          if (d === "ggcap.example") out[d] = "+1 (415) 555-0144";
        }
        return out;
      },
    });

    const [initialTab] = store.listTabs();
    expect(initialTab).toBeDefined();

    store.submitChatPrompt(initialTab!.id, "find 3 investors in SF");

    await expect
      .poll(() => store.listTabs().find((t) => t.id === initialTab!.id)?.job.status)
      .toBe("completed");

    const finished = store.listTabs().find((t) => t.id === initialTab!.id)!;
    expect(finished.title).toBe("San Francisco Investors");
    expect(finished.job.status).toBe("completed");
    expect(finished.leads).toHaveLength(3);
    expect(finished.job.verifiedCount).toBe(3);
    expect(finished.job.phoneCount).toBe(2);
    expect(finished.leads[0]?.phone).toBe("(415) 555-0199");

    const csv = buildCsvFromLeads(finished.leads);
    expect(csv).toContain("Full Name,Company,Domain,Title,Email,Email Verdict,Phone");
    expect(csv).toContain("maya@sequoiaseed.example");
    expect(csv).toContain("(415) 555-0199");

    const shared = store.shareTabToBot(finished.id, {
      id: "bot-ana",
      name: "Ana",
      workspacePath: botWorkspace,
    });
    expect(shared.ok).toBe(true);
    expect(shared.count).toBe(3);
    expect(NodeFS.existsSync(shared.filePath)).toBe(true);
    expect(shared.prompt).toContain(shared.filePath);
    expect(shared.prompt).toContain("Maya Lin");
  });

  it("supports creating, renaming, deleting tabs and removing individual leads", () => {
    const dir = makeTempDir();
    const store = createLeadFinderStore(dir, () => "2026-12-22T12:00:00.000Z");
    const second = store.createTab("Austin SaaS");
    expect(store.listTabs()).toHaveLength(2);

    const renamed = store.renameTab(second.id, "Austin B2B SaaS");
    expect(renamed.title).toBe("Austin B2B SaaS");

    const remaining = store.deleteTab(second.id);
    expect(remaining).toHaveLength(1);

    const ws = store.ensureWorkspace();
    expect(NodeFS.existsSync(NodePath.join(ws.workspacePath, "leads-cli.mjs"))).toBe(true);
    expect(NodeFS.existsSync(NodePath.join(ws.workspacePath, "AGENTS.md"))).toBe(true);

    const token = NodeFS.readFileSync(
      NodePath.join(ws.workspacePath, ".lead-finder-token"),
      "utf8",
    ).trim();
    expect(store.canAccessWithToken(token)).toBe(true);
    expect(store.canAccessWithToken("wrong-token")).toBe(false);

    const bulk = store.appendLeads(
      remaining[0]!.id,
      [
        {
          fullName: "Sam Rivera",
          company: "Apex Ventures",
          domain: "apexvc.example",
          title: "General Partner",
          email: "sam@apexvc.example",
          verdict: { verdict: "SEND", reason: "SMTP 250 OK" },
          phone: "(415) 555-0188",
          profileUrl: "https://www.linkedin.com/in/samrivera",
          about: "Leads seed rounds in AI developer tools across San Francisco.",
          icpScore: 91,
        },
      ],
      "SF VCs",
    );
    expect(bulk.added).toBe(1);
    expect(bulk.tab.title).toBe("SF VCs");
    expect(bulk.tab.leads[0]?.verdict).toBe("SEND");
    expect(bulk.tab.leads[0]?.profileUrl).toBe("https://www.linkedin.com/in/samrivera");
    expect(bulk.tab.leads[0]?.about).toContain("AI developer tools");
    expect(bulk.tab.job.verifiedCount).toBe(1);
    expect(bulk.tab.job.phoneCount).toBe(1);

    expect(extractVerdictString("[object Object]", true)).toBe("UNKNOWN");
    expect(extractVerdictString({ status: "plausible" }, true)).toBe("PLAUSIBLE");

    const linked = store.linkTabThread(remaining[0]!.id, {
      linkedEnvironmentId: "env-1",
      linkedProjectId: "proj-1",
      linkedThreadId: "thread-1",
    });
    expect(linked.linkedThreadId).toBe("thread-1");

    const prog = store.updateJobProgress(remaining[0]!.id, {
      status: "running",
      targetCount: 50,
      phase: "Scanning Crunchbase...",
    });
    expect(prog.job.status).toBe("running");
    expect(prog.job.targetCount).toBe(50);
  });
});
