// oxlint-disable effecttsgo/node-builtin-import -- Temp-dir test fixture for CSV password vault import.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterEach, describe, expect, it } from "@effect/vitest";

import { createPasswordVault } from "./passwordVault.ts";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) NodeFS.rmSync(dir, { recursive: true, force: true });
  }
});

describe("passwordVault", () => {
  it("imports Chrome password CSV rows and deduplicates by domain + username", () => {
    const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "buabot-pw-"));
    tempDirs.push(dir);
    const vault = createPasswordVault(dir, () => "2026-12-22T12:00:00.000Z", {
      syncBrowser: false,
    });

    const csv = [
      "name,url,username,password,note",
      'LinkedIn,https://www.linkedin.com/login,ali@example.com,"secret,123",',
      "X,https://x.com/i/flow/login,alisharjeel,pass456,",
      "LinkedIn,https://linkedin.com,ali@example.com,updated-secret,",
    ].join("\n");

    const res = vault.importCsv(csv);
    expect(res.ok).toBe(true);
    expect(res.imported).toBe(3);
    expect(res.total).toBe(2);
    expect(res.domains).toEqual(["linkedin.com", "x.com"]);

    const firefoxCsv = [
      '"url","username","password","httpRealm","formActionOrigin","guid","timeCreated","timeLastUsed","timePasswordChanged"',
      '"https://github.com","devuser","ghpass123","","https://github.com","{1}",1,1,1',
      '"chrome://FirefoxAccounts","acct","internal","","","{2}",1,1,1',
    ].join("\n");
    const ffRes = vault.importCsv(firefoxCsv);
    expect(ffRes.imported).toBe(1);
    expect(ffRes.domains).toContain("github.com");
  });
});
