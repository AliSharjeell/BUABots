// oxlint-disable effecttsgo/node-builtin-import -- Imported browser password vault and WSL Chromium Login Data SQLite sync run at the adapter boundary.
import * as NodeChildProcess from "node:child_process";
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

function encryptChromiumBasicV10(plaintext: string): string {
  const key = NodeCrypto.pbkdf2Sync("peanuts", "saltysalt", 1, 16, "sha1");
  const iv = Buffer.alloc(16, 0x20);
  const cipher = NodeCrypto.createCipheriv("aes-128-cbc", key, iv);
  const encrypted = Buffer.concat([
    Buffer.from("v10", "ascii"),
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  return encrypted.toString("base64");
}

function buildSignonRealm(rawUrl: string, domain: string): string {
  try {
    const parsed = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl || domain}`);
    return `${parsed.origin}/`;
  } catch {
    return `https://${domain}/`;
  }
}

const WSL_LOGIN_DATA_SYNC_SCRIPT = `
import base64, glob, json, os, sqlite3, sys, time

payload = json.loads(sys.stdin.read())
entries = payload.get("entries") or []
profiles_root = os.path.expanduser("~/.agent-gui-terminal/profiles")
os.makedirs(os.path.join(profiles_root, "master", "Default"), exist_ok=True)
targets = set(glob.glob(os.path.join(profiles_root, "*", "Default", "Login Data")))
master_db = os.path.join(profiles_root, "master", "Default", "Login Data")
if os.path.isfile(master_db):
    targets.add(master_db)

chrome_epoch_us = int((time.time() + 11644473600) * 1_000_000)
synced_profiles = 0
synced_rows = 0

for db_path in sorted(targets):
    if not os.path.isfile(db_path) or os.path.getsize(db_path) == 0:
        continue
    try:
        conn = sqlite3.connect(db_path, timeout=2.5)
        cols = [r[1] for r in conn.execute("PRAGMA table_info(logins)").fetchall()]
        if not {"origin_url", "username_value", "password_value", "signon_realm"}.issubset(set(cols)):
            conn.close()
            continue
        col_set = set(cols)
        for item in entries:
            origin_url = item["origin_url"]
            signon_realm = item["signon_realm"]
            username = item["username"]
            pw_blob = base64.b64decode(item["password_b64"])
            conn.execute(
                "DELETE FROM logins WHERE signon_realm = ? AND username_value = ?",
                (signon_realm, username),
            )
            values = {
                "origin_url": origin_url,
                "action_url": origin_url,
                "username_element": "",
                "username_value": username,
                "password_element": "",
                "password_value": pw_blob,
                "submit_element": "",
                "signon_realm": signon_realm,
                "date_created": chrome_epoch_us,
                "blacklisted_by_user": 0,
                "scheme": 0,
                "password_type": 0,
                "times_used": 1,
                "form_data": b"",
                "display_name": item.get("name") or "",
                "icon_url": "",
                "federation_url": "",
                "skip_zero_click": 0,
                "generation_upload_status": 0,
                "possible_username_pairs": b"",
                "date_last_used": chrome_epoch_us,
                "moving_blocked_for": b"",
                "date_password_modified": chrome_epoch_us,
            }
            use_cols = [c for c in values.keys() if c in col_set]
            placeholders = ", ".join("?" for _ in use_cols)
            col_sql = ", ".join(use_cols)
            conn.execute(
                f"INSERT OR REPLACE INTO logins ({col_sql}) VALUES ({placeholders})",
                [values[c] for c in use_cols],
            )
            synced_rows += 1
        conn.commit()
        conn.close()
        synced_profiles += 1
    except Exception:
        pass

print(json.dumps({"syncedProfiles": synced_profiles, "syncedRows": synced_rows}))
`;

function syncPasswordsIntoWslChromium(entries: ReadonlyArray<ImportedPasswordEntry>): {
  readonly syncedProfiles: number;
} {
  if (entries.length === 0) return { syncedProfiles: 0 };
  const payload = {
    entries: entries.map((entry) => ({
      name: entry.name,
      origin_url: entry.url || `https://${entry.domain}/`,
      signon_realm: buildSignonRealm(entry.url, entry.domain),
      username: entry.username,
      password_b64: encryptChromiumBasicV10(entry.password),
    })),
  };
  try {
    const isWin = NodePath.sep === "\\";
    const cmd = isWin ? "wsl.exe" : "python3";
    const args = isWin
      ? ["-e", "python3", "-c", WSL_LOGIN_DATA_SYNC_SCRIPT]
      : ["-c", WSL_LOGIN_DATA_SYNC_SCRIPT];
    const out = NodeChildProcess.execFileSync(cmd, args, {
      input: JSON.stringify(payload),
      encoding: "utf8",
      timeout: 12_000,
      windowsHide: true,
    });
    const parsed = JSON.parse(out.trim() || "{}") as { readonly syncedProfiles?: number };
    return { syncedProfiles: Number(parsed.syncedProfiles ?? 0) || 0 };
  } catch {
    return { syncedProfiles: 0 };
  }
}

export function createPasswordVault(
  stateDir: string,
  nowIso: () => string,
  options?: { readonly syncBrowser?: boolean },
) {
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
    const synced =
      options?.syncBrowser === false ? { syncedProfiles: 0 } : syncPasswordsIntoWslChromium(merged);
    return {
      ok: true,
      imported: addedOrUpdated,
      syncedProfiles: synced.syncedProfiles,
      ...summary(merged),
    };
  };

  return {
    summary: () => summary(),
    importCsv,
  };
}
