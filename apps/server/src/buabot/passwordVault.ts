// oxlint-disable effecttsgo/node-builtin-import -- Imported browser password vault is stored on disk with mode 0600 alongside bot state.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

export interface ImportedPasswordEntry {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly domain: string;
  readonly username: string;
  readonly password: string;
  readonly importedAt: string;
}

export interface ImportedPasswordsSummary {
  readonly total: number;
  readonly domains: ReadonlyArray<string>;
}

function parseCsvRows(raw: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (raw[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      field = "";
      if (row.some((cell) => cell.trim().length > 0)) rows.push(row);
      row = [];
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim().length > 0)) rows.push(row);
  return rows;
}

function extractDomain(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    return parsed.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return trimmed.toLowerCase();
  }
}

export function parsePasswordsCsv(
  csvText: string,
  nowIso: string,
): ReadonlyArray<ImportedPasswordEntry> {
  const cleaned = csvText.replace(/^\uFEFF/, "");
  const rows = parseCsvRows(cleaned);
  if (rows.length < 2) return [];

  const headers = rows[0]!.map((h) => h.trim().toLowerCase());
  const findCol = (aliases: readonly string[]) =>
    headers.findIndex((h) => aliases.some((a) => h === a || h.includes(a)));

  const nameIdx = findCol(["name", "title", "service"]);
  const urlIdx = findCol(["url", "website", "origin", "login_uri", "uri", "host"]);
  const userIdx = findCol(["username", "login_username", "login", "email", "user"]);
  const passIdx = findCol(["password", "login_password", "pass"]);

  if (passIdx === -1 || (urlIdx === -1 && nameIdx === -1)) {
    throw new Error(
      "CSV must include a header row with url (or name), username, and password columns (standard Chrome/Edge/Bitwarden export).",
    );
  }

  const out: ImportedPasswordEntry[] = [];
  for (const row of rows.slice(1)) {
    const url = (urlIdx >= 0 ? (row[urlIdx] ?? "") : "").trim();
    const name = (nameIdx >= 0 ? (row[nameIdx] ?? "") : "").trim() || extractDomain(url);
    const username = (userIdx >= 0 ? (row[userIdx] ?? "") : "").trim();
    const password = (row[passIdx] ?? "").trim();
    const domain = extractDomain(url || name);
    if (!domain || !password) continue;
    out.push({
      id: `pw_${NodeCrypto.randomBytes(5).toString("hex")}`,
      name,
      url: url || `https://${domain}`,
      domain,
      username,
      password,
      importedAt: nowIso,
    });
  }
  return out;
}

export function createPasswordVault(stateDir: string, nowIso: () => string) {
  const vaultPath = NodePath.join(stateDir, "imported-passwords.json");

  const readAll = (): ImportedPasswordEntry[] => {
    if (!NodeFS.existsSync(vaultPath)) return [];
    try {
      const parsed: unknown = JSON.parse(NodeFS.readFileSync(vaultPath, "utf8"));
      return Array.isArray(parsed) ? (parsed as ImportedPasswordEntry[]) : [];
    } catch {
      return [];
    }
  };

  const writeAll = (entries: ReadonlyArray<ImportedPasswordEntry>) => {
    NodeFS.mkdirSync(NodePath.dirname(vaultPath), { recursive: true });
    const tmp = `${vaultPath}.tmp-${process.pid}-${NodeCrypto.randomUUID()}`;
    NodeFS.writeFileSync(tmp, JSON.stringify(entries, null, 2), { encoding: "utf8", mode: 0o600 });
    NodeFS.renameSync(tmp, vaultPath);
  };

  const summary = (entries = readAll()): ImportedPasswordsSummary => {
    const domains = [...new Set(entries.map((e) => e.domain).filter(Boolean))].sort();
    return { total: entries.length, domains: domains.slice(0, 100) };
  };

  const importCsv = (csvText: string) => {
    const parsed = parsePasswordsCsv(csvText, nowIso());
    const existing = readAll();
    const byKey = new Map<string, ImportedPasswordEntry>();
    for (const item of existing) {
      byKey.set(`${item.domain}\0${item.username.toLowerCase()}`, item);
    }
    let addedOrUpdated = 0;
    for (const item of parsed) {
      byKey.set(`${item.domain}\0${item.username.toLowerCase()}`, item);
      addedOrUpdated += 1;
    }
    const merged = [...byKey.values()];
    writeAll(merged);
    return {
      ok: true,
      imported: addedOrUpdated,
      ...summary(merged),
    };
  };

  return {
    summary: () => summary(),
    importCsv,
  };
}
