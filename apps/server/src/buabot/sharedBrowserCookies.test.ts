// oxlint-disable effecttsgo/node-builtin-import -- Temp-dir test fixture for on-disk cookie vault helpers.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterEach, describe, expect, it } from "@effect/vitest";
import {
  mergeIntoSharedCookiesVault,
  mergeSharedCookies,
  readSharedCookies,
} from "./sharedBrowserCookies.ts";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) NodeFS.rmSync(dir, { recursive: true, force: true });
  }
});

describe("sharedBrowserCookies", () => {
  it("merges distinct site logins across bots and lets newer cookies win", () => {
    const now = 1_800_000_000;
    const merged = mergeSharedCookies(
      [
        {
          name: "li_at",
          value: "alex-linkedin-token",
          domain: ".linkedin.com",
          path: "/",
          secure: true,
          httpOnly: true,
          sameSite: "None",
          expires: now + 3600,
        },
        {
          name: "user_session",
          value: "old-github",
          domain: ".github.com",
          path: "/",
          secure: true,
          expires: now + 3600,
        },
      ],
      [
        {
          name: "user_session",
          value: "fresh-github",
          domain: ".github.com",
          path: "/",
          secure: true,
          expires: now + 7200,
        },
        {
          name: "expired_cookie",
          value: "gone",
          domain: ".example.com",
          path: "/",
          expires: now - 10,
        },
      ],
      now,
    );

    const byKey = new Map(merged.map((cookie) => [`${cookie.domain}:${cookie.name}`, cookie]));
    expect(byKey.get(".linkedin.com:li_at")?.value).toBe("alex-linkedin-token");
    expect(byKey.get(".github.com:user_session")?.value).toBe("fresh-github");
    expect(byKey.has(".example.com:expired_cookie")).toBe(false);
  });

  it("persists and reloads shared cookies across bots via the vault file", () => {
    const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "buabot-cookies-"));
    tempDirs.push(dir);
    const vault = NodePath.join(dir, "bot-browsers", "_shared-cookies.json");

    mergeIntoSharedCookiesVault(vault, [
      { name: "li_at", value: "alex-session", domain: ".linkedin.com", path: "/", secure: true },
    ]);
    mergeIntoSharedCookiesVault(vault, [
      { name: "auth_token", value: "ana-x", domain: ".x.com", path: "/", secure: true },
    ]);

    const reloaded = readSharedCookies(vault);
    const values = Object.fromEntries(reloaded.map((c) => [`${c.domain}:${c.name}`, c.value]));
    expect(values).toEqual({
      ".linkedin.com:li_at": "alex-session",
      ".x.com:auth_token": "ana-x",
    });
  });
});
