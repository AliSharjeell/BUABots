// oxlint-disable effecttsgo/node-builtin-import effecttsgo/global-fetch -- GTM mailbox vault, Google OAuth token exchange, and GTMApp Python bridge run at the adapter boundary.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

export interface GtmMailbox {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly authType: "app_password" | "oauth";
  readonly appPassword: string;
  readonly oauthAccessToken: string;
  readonly oauthRefreshToken: string;
  readonly oauthExpiresAt: string;
  readonly smtpHost: string;
  readonly smtpPort: number;
  readonly dailyLimit: number;
  readonly sentToday: number;
  readonly sentTodayDate: string;
  readonly status: "ready" | "paused";
  readonly lastSentAt: string | null;
  readonly createdAt: string;
}

export interface GtmOAuthConfig {
  readonly clientId: string;
  readonly clientSecret: string;
}

export interface GtmSentRecord {
  readonly id: string;
  readonly fromEmail: string;
  readonly toEmail: string;
  readonly subject: string;
  readonly bodyPreview: string;
  readonly status: "sent" | "dry_run";
  readonly spamScore: number;
  readonly sentAt: string;
}

export interface SpamRiskReport {
  readonly score: number;
  readonly grade: "A" | "B" | "C" | "D" | "F";
  readonly safeToSend: boolean;
  readonly warnings: ReadonlyArray<string>;
}

const SPAM_TRIGGER_PHRASES = [
  "guaranteed",
  "act now",
  "free money",
  "click here",
  "limited time offer",
  "100% free",
  "risk-free",
  "buy now",
  "no obligation",
  "winner",
];

export function evaluateSpamRisk(subject: string, body: string): SpamRiskReport {
  const warnings: string[] = [];
  let score = 0;
  const trimmedSubject = subject.trim();
  const trimmedBody = body.trim();
  const combined = `${trimmedSubject}\n${trimmedBody}`.toLowerCase();

  if (!trimmedSubject) {
    score += 35;
    warnings.push("Subject is empty.");
  }
  if (trimmedSubject.length > 90) {
    score += 12;
    warnings.push("Subject exceeds 90 characters.");
  }
  if (trimmedSubject.length >= 6 && trimmedSubject === trimmedSubject.toUpperCase()) {
    score += 20;
    warnings.push("Subject is ALL CAPS.");
  }
  const exclamations = (trimmedSubject + trimmedBody).match(/!/g)?.length ?? 0;
  if (exclamations > 3) {
    score += 12;
    warnings.push("Too many exclamation marks.");
  }
  const links = trimmedBody.match(/https?:\/\/\S+/gi)?.length ?? 0;
  if (links > 2) {
    score += 18;
    warnings.push("More than 2 links in initial outreach email.");
  }
  const hits = SPAM_TRIGGER_PHRASES.filter((phrase) => combined.includes(phrase));
  if (hits.length > 0) {
    score += Math.min(40, hits.length * 14);
    warnings.push(`Spam trigger phrases: ${hits.join(", ")}.`);
  }
  const wordCount = trimmedBody.split(/\s+/).filter(Boolean).length;
  if (wordCount > 260) {
    score += 10;
    warnings.push("Body exceeds 260 words; keep cold emails concise.");
  }

  const grade: SpamRiskReport["grade"] =
    score <= 15 ? "A" : score <= 30 ? "B" : score <= 50 ? "C" : score <= 70 ? "D" : "F";
  return {
    score: Math.min(100, score),
    grade,
    safeToSend: score < 55,
    warnings,
  };
}

function readJson<T>(filePath: string, fallback: T): T {
  if (!NodeFS.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(NodeFS.readFileSync(filePath, "utf8")) as T;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath: string, value: unknown): void {
  NodeFS.mkdirSync(NodePath.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${NodeCrypto.randomUUID()}`;
  NodeFS.writeFileSync(tmp, JSON.stringify(value, null, 2), { encoding: "utf8", mode: 0o600 });
  NodeFS.renameSync(tmp, filePath);
}

function resolveGtmRoot(): string | null {
  const candidates = [
    process.env.GTMAPP_DIR || null,
    process.env.GTMAPP_ENGINES_DIR ? NodePath.dirname(process.env.GTMAPP_ENGINES_DIR) : null,
    "C:\\AppsNew\\GTMApp",
    NodePath.resolve(process.cwd(), "..", "GTMApp"),
  ].filter((item): item is string => Boolean(item));
  for (const cand of candidates) {
    if (NodeFS.existsSync(NodePath.join(cand, "engines", "runner.py"))) return cand;
  }
  return null;
}

function resolveGtmRunnerPath(): string | null {
  const root = resolveGtmRoot();
  return root ? NodePath.join(root, "engines", "runner.py") : null;
}

function readGtmAppLegacySeed(): {
  readonly oauth: GtmOAuthConfig | null;
  readonly mailboxes: ReadonlyArray<{
    readonly email: string;
    readonly displayName: string;
    readonly authType: "app_password" | "oauth";
    readonly appPassword: string;
    readonly oauthAccessToken: string;
    readonly oauthRefreshToken: string;
    readonly oauthExpiresAt: string;
    readonly dailyLimit: number;
  }>;
} {
  const root = resolveGtmRoot();
  if (!root) return { oauth: null, mailboxes: [] };
  const dbPath = NodePath.join(root, "data", "gtmapp.db");
  if (!NodeFS.existsSync(dbPath)) return { oauth: null, mailboxes: [] };
  try {
    const pyScript = [
      "import json, sqlite3, sys",
      "conn = sqlite3.connect(f'file:{sys.argv[1]}?mode=ro', uri=True)",
      'settings = dict(conn.execute(\'SELECT key, value FROM settings WHERE key IN ("google_oauth_client_id","google_oauth_client_secret")\').fetchall())',
      "rows = conn.execute('SELECT email, display_name, auth_type, smtp_pass, oauth_access_token, oauth_refresh_token, oauth_expires_at, daily_limit FROM mailboxes').fetchall()",
      "print(json.dumps({'settings': settings, 'mailboxes': [list(r) for r in rows]}))",
    ].join("\n");
    const out = NodeChildProcess.execFileSync(
      process.env.PYTHON_BIN || "python",
      ["-c", pyScript, dbPath],
      { encoding: "utf8", timeout: 4000, windowsHide: true },
    );
    const parsed = JSON.parse(out.trim()) as {
      readonly settings?: Record<string, string>;
      readonly mailboxes?: ReadonlyArray<readonly unknown[]>;
    };
    const cid = (parsed.settings?.google_oauth_client_id ?? "").trim();
    const csec = (parsed.settings?.google_oauth_client_secret ?? "").trim();
    const mailboxes = (parsed.mailboxes ?? [])
      .map((row) => ({
        email: String(row[0] ?? "")
          .trim()
          .toLowerCase(),
        displayName: String(row[1] ?? ""),
        authType: (row[2] === "oauth" ? "oauth" : "app_password") as "app_password" | "oauth",
        appPassword: String(row[3] ?? ""),
        oauthAccessToken: String(row[4] ?? ""),
        oauthRefreshToken: String(row[5] ?? ""),
        oauthExpiresAt: String(row[6] ?? ""),
        dailyLimit: Number(row[7] ?? 20) || 20,
      }))
      .filter((m) => m.email.includes("@"));
    return {
      oauth: cid && csec ? { clientId: cid, clientSecret: csec } : null,
      mailboxes,
    };
  } catch {
    return { oauth: null, mailboxes: [] };
  }
}

function runPythonJson<T>(
  scriptArgs: readonly string[],
  stdinPayload: Record<string, unknown>,
  timeoutMs = 120_000,
): Promise<T> {
  const pythonBin = process.env.PYTHON_BIN || "python";
  return new Promise<T>((resolve, reject) => {
    const child = NodeChildProcess.spawn(pythonBin, [...scriptArgs], {
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      timeout: timeoutMs,
    });
    let stdout = "";
    let stderr = "";
    let settled = false;

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    child.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      if (signal === "SIGTERM" && !stdout.trim()) {
        reject(new Error(`Python GTM engine timed out after ${timeoutMs}ms`));
        return;
      }
      const trimmed = stdout.trim();
      if (!trimmed) {
        reject(new Error(`GTM engine exited ${code}: ${stderr.slice(0, 400)}`));
        return;
      }
      const start = trimmed.indexOf("{");
      try {
        const parsed = JSON.parse(start >= 0 ? trimmed.slice(start) : trimmed) as {
          readonly ok?: boolean;
          readonly data?: T;
          readonly error?: string;
        };
        if (parsed.ok === false) {
          reject(new Error(parsed.error || "GTM engine returned an error"));
          return;
        }
        resolve((parsed.data !== undefined ? parsed.data : parsed) as T);
      } catch (err) {
        reject(
          new Error(`Invalid JSON from GTM engine: ${String(err)} (${trimmed.slice(0, 200)})`),
        );
      }
    });
    child.stdin.write(JSON.stringify(stdinPayload));
    child.stdin.end();
  });
}

const SMTP_SEND_SCRIPT = `
import base64, json, smtplib, sys
from email.message import EmailMessage

payload = json.loads(sys.stdin.read())
msg = EmailMessage()
from_email = payload["from_email"]
display_name = (payload.get("display_name") or "").strip()
msg["From"] = f"{display_name} <{from_email}>" if display_name else from_email
msg["To"] = payload["to_email"]
msg["Subject"] = payload["subject"]
if payload.get("in_reply_to"):
    msg["In-Reply-To"] = payload["in_reply_to"]
    msg["References"] = payload["in_reply_to"]
msg.set_content(payload["body"])

host = payload.get("smtp_host") or "smtp.gmail.com"
port = int(payload.get("smtp_port") or 587)
with smtplib.SMTP(host, port, timeout=25) as server:
    server.ehlo()
    if port == 587:
        server.starttls()
        server.ehlo()
    if payload.get("auth_type") == "oauth" and payload.get("access_token"):
        auth_str = f"user={from_email}\\x01auth=Bearer {payload['access_token']}\\x01\\x01"
        b64 = base64.b64encode(auth_str.encode("utf-8")).decode("ascii")
        code, resp = server.docmd("AUTH", f"XOAUTH2 {b64}")
        if code != 235:
            raise RuntimeError(f"Gmail OAuth2 auth failed ({code}): {resp}")
    else:
        server.login(from_email, payload["app_password"])
    server.send_message(msg)
print(json.dumps({"ok": True, "data": {"sent": True}}))
`;

export function createGtmBridge(
  stateDir: string,
  nowIso: () => string,
  options?: { readonly seedFromGtmApp?: boolean },
) {
  const mailboxesPath = NodePath.join(stateDir, "gtm-mailboxes.json");
  const historyPath = NodePath.join(stateDir, "gtm-sent.json");
  const oauthPath = NodePath.join(stateDir, "gtm-google-oauth.json");
  let legacySeeded = options?.seedFromGtmApp === false;

  const todayKey = () => nowIso().slice(0, 10);

  const ensureLegacyImported = () => {
    if (legacySeeded) return;
    legacySeeded = true;
    const hasLocalMailboxes = NodeFS.existsSync(mailboxesPath);
    const hasLocalOAuth = NodeFS.existsSync(oauthPath);
    if (hasLocalMailboxes && hasLocalOAuth) return;
    const seed = readGtmAppLegacySeed();
    if (!hasLocalOAuth && seed.oauth) {
      writeJsonAtomic(oauthPath, seed.oauth);
    }
    if (!hasLocalMailboxes && seed.mailboxes.length > 0) {
      const now = nowIso();
      const today = todayKey();
      const imported: GtmMailbox[] = seed.mailboxes.map((m) => ({
        id: `mb_${NodeCrypto.randomBytes(5).toString("hex")}`,
        email: m.email,
        displayName: m.displayName,
        authType: m.authType,
        appPassword: m.appPassword,
        oauthAccessToken: m.oauthAccessToken,
        oauthRefreshToken: m.oauthRefreshToken,
        oauthExpiresAt: m.oauthExpiresAt,
        smtpHost: "smtp.gmail.com",
        smtpPort: 587,
        dailyLimit: m.dailyLimit,
        sentToday: 0,
        sentTodayDate: today,
        status: "ready",
        lastSentAt: null,
        createdAt: now,
      }));
      writeJsonAtomic(mailboxesPath, imported);
    }
  };

  const getGoogleOAuthConfig = (): GtmOAuthConfig => {
    ensureLegacyImported();
    const saved = readJson<Partial<GtmOAuthConfig>>(oauthPath, {});
    return {
      clientId: (saved.clientId || process.env.GOOGLE_CLIENT_ID || "").trim(),
      clientSecret: (saved.clientSecret || process.env.GOOGLE_CLIENT_SECRET || "").trim(),
    };
  };

  const saveGoogleOAuthConfig = (clientId: string, clientSecret: string) => {
    const cleanId = clientId.trim();
    const cleanSecret = clientSecret.trim();
    if (!cleanId || !cleanSecret) {
      throw new Error("Both Google OAuth Client ID and Client Secret are required.");
    }
    writeJsonAtomic(oauthPath, { clientId: cleanId, clientSecret: cleanSecret });
    return { ok: true, hasGoogleOAuth: true, clientId: cleanId };
  };

  const loadMailboxes = (): GtmMailbox[] => {
    ensureLegacyImported();
    const today = todayKey();
    const raw = readJson<Partial<GtmMailbox>[]>(mailboxesPath, []);
    const list: GtmMailbox[] = Array.isArray(raw)
      ? raw.map((mb) => ({
          id: mb.id || `mb_${NodeCrypto.randomBytes(5).toString("hex")}`,
          email: (mb.email || "").trim().toLowerCase(),
          displayName: mb.displayName || "",
          authType: mb.authType === "oauth" ? "oauth" : "app_password",
          appPassword: mb.appPassword || "",
          oauthAccessToken: mb.oauthAccessToken || "",
          oauthRefreshToken: mb.oauthRefreshToken || "",
          oauthExpiresAt: mb.oauthExpiresAt || "",
          smtpHost: mb.smtpHost || "smtp.gmail.com",
          smtpPort: mb.smtpPort || 587,
          dailyLimit: mb.dailyLimit || 25,
          sentToday: mb.sentTodayDate === today ? (mb.sentToday ?? 0) : 0,
          sentTodayDate: today,
          status: mb.status === "paused" ? "paused" : "ready",
          lastSentAt: mb.lastSentAt ?? null,
          createdAt: mb.createdAt || nowIso(),
        }))
      : [];
    return list.filter((m) => m.email.includes("@"));
  };

  const listPublicMailboxes = () =>
    loadMailboxes().map((mb) => ({
      id: mb.id,
      email: mb.email,
      displayName: mb.displayName,
      authType: mb.authType,
      dailyLimit: mb.dailyLimit,
      sentToday: mb.sentToday,
      remainingToday: Math.max(0, mb.dailyLimit - mb.sentToday),
      status: mb.status,
      lastSentAt: mb.lastSentAt,
    }));

  const upsertMailbox = (record: GtmMailbox): GtmMailbox[] => {
    const existing = loadMailboxes();
    const idx = existing.findIndex((m) => m.email === record.email);
    const updated =
      idx >= 0 ? existing.map((item, i) => (i === idx ? record : item)) : [...existing, record];
    writeJsonAtomic(mailboxesPath, updated);
    return updated;
  };

  const addGmailMailbox = (input: {
    readonly email: string;
    readonly appPassword: string;
    readonly displayName?: string;
    readonly dailyLimit?: number;
  }) => {
    const email = input.email.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      throw new Error("Provide a valid Gmail address.");
    }
    const cleanPass = input.appPassword.replace(/\s+/g, "").trim();
    if (cleanPass.length < 8) {
      throw new Error(
        "Provide a 16-character Google App Password (create one at myaccount.google.com/apppasswords).",
      );
    }
    const dailyLimit = Math.max(1, Math.min(200, Number(input.dailyLimit ?? 25) || 25));
    const existing = loadMailboxes().find((m) => m.email === email);
    const nextRecord: GtmMailbox = {
      id: existing?.id ?? `mb_${NodeCrypto.randomBytes(5).toString("hex")}`,
      email,
      displayName: (input.displayName ?? existing?.displayName ?? "").trim(),
      authType: "app_password",
      appPassword: cleanPass,
      oauthAccessToken: existing?.oauthAccessToken ?? "",
      oauthRefreshToken: existing?.oauthRefreshToken ?? "",
      oauthExpiresAt: existing?.oauthExpiresAt ?? "",
      smtpHost: "smtp.gmail.com",
      smtpPort: 587,
      dailyLimit,
      sentToday: existing?.sentToday ?? 0,
      sentTodayDate: todayKey(),
      status: "ready",
      lastSentAt: existing?.lastSentAt ?? null,
      createdAt: existing?.createdAt ?? nowIso(),
    };
    const updated = upsertMailbox(nextRecord);
    return {
      ok: true,
      email: nextRecord.email,
      displayName: nextRecord.displayName,
      dailyLimit: nextRecord.dailyLimit,
      totalMailboxes: updated.length,
    };
  };

  const buildGoogleOAuthUrl = (redirectUri: string) => {
    const cfg = getGoogleOAuthConfig();
    if (!cfg.clientId || !cfg.clientSecret) {
      throw new Error(
        "Google OAuth Client ID and Secret are not configured yet. Add them in Connect Gmail first.",
      );
    }
    const params = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      access_type: "offline",
      prompt: "consent select_account",
      scope: [
        "https://mail.google.com/",
        "https://www.googleapis.com/auth/userinfo.email",
        "https://www.googleapis.com/auth/userinfo.profile",
      ].join(" "),
    });
    return {
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      redirectUri,
    };
  };

  const completeGoogleOAuthCallback = async (code: string, redirectUri: string) => {
    const cfg = getGoogleOAuthConfig();
    if (!cfg.clientId || !cfg.clientSecret) {
      throw new Error("Google OAuth credentials are not configured.");
    }
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });
    const tokenData = (await tokenRes.json()) as {
      readonly access_token?: string;
      readonly refresh_token?: string;
      readonly expires_in?: number;
      readonly error_description?: string;
    };
    if (!tokenRes.ok || !tokenData.access_token) {
      throw new Error(
        tokenData.error_description || `Google token exchange failed (${tokenRes.status})`,
      );
    }
    const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = (await profileRes.json()) as {
      readonly email?: string;
      readonly name?: string;
    };
    const email = (profile.email ?? "").trim().toLowerCase();
    if (!email) throw new Error("Could not read Gmail address from Google OAuth response.");

    const existing = loadMailboxes().find((m) => m.email === email);
    const expiresAt = nowIso();
    const record: GtmMailbox = {
      id: existing?.id ?? `mb_${NodeCrypto.randomBytes(5).toString("hex")}`,
      email,
      displayName: (profile.name ?? existing?.displayName ?? "").trim(),
      authType: "oauth",
      appPassword: existing?.appPassword ?? "",
      oauthAccessToken: tokenData.access_token,
      oauthRefreshToken: tokenData.refresh_token || existing?.oauthRefreshToken || "",
      oauthExpiresAt: expiresAt,
      smtpHost: "smtp.gmail.com",
      smtpPort: 587,
      dailyLimit: existing?.dailyLimit ?? 25,
      sentToday: existing?.sentToday ?? 0,
      sentTodayDate: todayKey(),
      status: "ready",
      lastSentAt: existing?.lastSentAt ?? null,
      createdAt: existing?.createdAt ?? nowIso(),
    };
    upsertMailbox(record);
    return { email: record.email, displayName: record.displayName };
  };

  const refreshOAuthAccessToken = async (mailbox: GtmMailbox): Promise<string> => {
    if (!mailbox.oauthRefreshToken) return mailbox.oauthAccessToken;
    const cfg = getGoogleOAuthConfig();
    if (!cfg.clientId || !cfg.clientSecret) return mailbox.oauthAccessToken;
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        refresh_token: mailbox.oauthRefreshToken,
        grant_type: "refresh_token",
      }),
    });
    const data = (await res.json()) as { readonly access_token?: string };
    if (!res.ok || !data.access_token) return mailbox.oauthAccessToken;
    upsertMailbox({ ...mailbox, oauthAccessToken: data.access_token, oauthExpiresAt: nowIso() });
    return data.access_token;
  };

  const removeMailbox = (emailRaw: string) => {
    const email = emailRaw.trim().toLowerCase();
    const existing = loadMailboxes();
    const next = existing.filter((m) => m.email !== email);
    if (next.length === existing.length) {
      throw new Error(`Mailbox '${email}' not found.`);
    }
    writeJsonAtomic(mailboxesPath, next);
    return { ok: true, removed: email, remainingMailboxes: next.length };
  };

  const pickBestMailbox = (preferredEmail?: string): GtmMailbox => {
    const all = loadMailboxes().filter((m) => m.status === "ready");
    if (all.length === 0) {
      throw new Error(
        "No Gmail accounts connected yet. Click the Gmail icon in the sidebar or run: node openbua.mjs mail add-gmail EMAIL APP_PASSWORD",
      );
    }
    if (preferredEmail) {
      const target = preferredEmail.trim().toLowerCase();
      const match = all.find((m) => m.email === target);
      if (!match) throw new Error(`Connected Gmail '${target}' not found.`);
      return match;
    }
    const underCap = all
      .filter((m) => m.sentToday < m.dailyLimit)
      .sort((a, b) => a.sentToday - b.sentToday);
    if (underCap.length === 0) {
      throw new Error("All connected Gmail accounts have reached their safe daily send limit.");
    }
    return underCap[0]!;
  };

  const sendEmail = async (input: {
    readonly toEmail: string;
    readonly subject: string;
    readonly body: string;
    readonly fromEmail?: string;
    readonly inReplyTo?: string;
    readonly dryRun?: boolean;
    readonly allowRisky?: boolean;
  }) => {
    const toEmail = input.toEmail.trim().toLowerCase();
    if (!toEmail || !toEmail.includes("@")) throw new Error("Provide a valid recipient email.");
    const spamRisk = evaluateSpamRisk(input.subject, input.body);
    if (!spamRisk.safeToSend && !input.allowRisky) {
      throw new Error(
        `Blocked by Spam Guard (Grade ${spamRisk.grade}, risk ${spamRisk.score}): ${spamRisk.warnings.join(" ")}`,
      );
    }
    const mailbox = pickBestMailbox(input.fromEmail);
    const sentAt = nowIso();
    if (!input.dryRun) {
      const accessToken =
        mailbox.authType === "oauth" ? await refreshOAuthAccessToken(mailbox) : "";
      await runPythonJson(
        ["-c", SMTP_SEND_SCRIPT],
        {
          from_email: mailbox.email,
          display_name: mailbox.displayName,
          auth_type: mailbox.authType,
          app_password: mailbox.appPassword,
          access_token: accessToken,
          smtp_host: mailbox.smtpHost,
          smtp_port: mailbox.smtpPort,
          to_email: toEmail,
          subject: input.subject,
          body: input.body,
          ...(input.inReplyTo ? { in_reply_to: input.inReplyTo } : {}),
        },
        30_000,
      );
      const updated = loadMailboxes().map((mb) =>
        mb.id === mailbox.id
          ? { ...mb, sentToday: mb.sentToday + 1, sentTodayDate: todayKey(), lastSentAt: sentAt }
          : mb,
      );
      writeJsonAtomic(mailboxesPath, updated);
    }
    const record: GtmSentRecord = {
      id: `msg_${NodeCrypto.randomBytes(5).toString("hex")}`,
      fromEmail: mailbox.email,
      toEmail,
      subject: input.subject,
      bodyPreview: input.body.slice(0, 180),
      status: input.dryRun ? "dry_run" : "sent",
      spamScore: spamRisk.score,
      sentAt,
    };
    const history = [record, ...readJson<GtmSentRecord[]>(historyPath, [])].slice(0, 200);
    writeJsonAtomic(historyPath, history);
    return {
      ok: true,
      ...record,
      spamRisk,
    };
  };

  const runLeadEngine = async (command: string, payload: Record<string, unknown>) => {
    const runner = resolveGtmRunnerPath();
    if (!runner) {
      throw new Error(
        "GTMApp Python engine (engines/runner.py) not found. Set GTMAPP_ENGINES_DIR or keep C:\\AppsNew\\GTMApp installed.",
      );
    }
    return runPythonJson<Record<string, unknown>>([runner, command], payload, 150_000);
  };

  return {
    getGoogleOAuthStatus: () => {
      const cfg = getGoogleOAuthConfig();
      return {
        hasGoogleOAuth: Boolean(cfg.clientId && cfg.clientSecret),
        clientId: cfg.clientId,
      };
    },
    saveGoogleOAuthConfig,
    buildGoogleOAuthUrl,
    completeGoogleOAuthCallback,
    listPublicMailboxes,
    addGmailMailbox,
    removeMailbox,
    sendEmail,
    listHistory: (limit = 20) => readJson<GtmSentRecord[]>(historyPath, []).slice(0, limit),
    findLeads: (input: {
      readonly industry: string;
      readonly region?: string;
      readonly limit?: number;
      readonly verify?: boolean;
      readonly freeMode?: boolean;
    }) =>
      runLeadEngine("opengtm_pipeline", {
        industry: input.industry,
        region: input.region || "United States",
        limit: Math.max(1, Math.min(25, Number(input.limit ?? 8) || 8)),
        research: true,
        verify: input.verify !== false,
        free_mode: Boolean(input.freeMode),
      }),
    verifyEmail: (email: string, skipSmtp = false) =>
      runLeadEngine("verify", { email, skip_smtp: skipSmtp }),
    discoverEmails: (domain: string, personName = "") =>
      runLeadEngine("discover_emails", { domain, person_name: personName, verify: true }),
    auditDomain: (domain: string) => runLeadEngine("audit_domain", { domain }),
  };
}
