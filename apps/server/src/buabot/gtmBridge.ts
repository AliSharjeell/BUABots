// oxlint-disable effecttsgo/node-builtin-import -- GTM mailbox vault and GTMApp Python engine bridge run local filesystem/process operations at the adapter boundary.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

export interface GtmMailbox {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly appPassword: string;
  readonly smtpHost: string;
  readonly smtpPort: number;
  readonly dailyLimit: number;
  readonly sentToday: number;
  readonly sentTodayDate: string;
  readonly status: "ready" | "paused";
  readonly lastSentAt: string | null;
  readonly createdAt: string;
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

function readJsonArray<T>(filePath: string): T[] {
  if (!NodeFS.existsSync(filePath)) return [];
  try {
    const parsed: unknown = JSON.parse(NodeFS.readFileSync(filePath, "utf8"));
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeJsonAtomic(filePath: string, value: unknown): void {
  NodeFS.mkdirSync(NodePath.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${NodeCrypto.randomUUID()}`;
  NodeFS.writeFileSync(tmp, JSON.stringify(value, null, 2), { encoding: "utf8", mode: 0o600 });
  NodeFS.renameSync(tmp, filePath);
}

function resolveGtmRunnerPath(): string | null {
  const candidates = [
    process.env.GTMAPP_ENGINES_DIR
      ? NodePath.join(process.env.GTMAPP_ENGINES_DIR, "runner.py")
      : null,
    "C:\\AppsNew\\GTMApp\\engines\\runner.py",
    NodePath.resolve(process.cwd(), "..", "GTMApp", "engines", "runner.py"),
  ].filter((item): item is string => Boolean(item));
  for (const cand of candidates) {
    if (NodeFS.existsSync(cand)) return cand;
  }
  return null;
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
import json, smtplib, sys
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
    server.login(from_email, payload["app_password"])
    server.send_message(msg)
print(json.dumps({"ok": True, "data": {"sent": True}}))
`;

export function createGtmBridge(stateDir: string, nowIso: () => string) {
  const mailboxesPath = NodePath.join(stateDir, "gtm-mailboxes.json");
  const historyPath = NodePath.join(stateDir, "gtm-sent.json");

  const todayKey = () => nowIso().slice(0, 10);

  const loadMailboxes = (): GtmMailbox[] => {
    const today = todayKey();
    const list = readJsonArray<GtmMailbox>(mailboxesPath);
    let dirty = false;
    const normalized = list.map((mb) => {
      if (mb.sentTodayDate !== today) {
        dirty = true;
        return { ...mb, sentToday: 0, sentTodayDate: today };
      }
      return mb;
    });
    if (dirty) writeJsonAtomic(mailboxesPath, normalized);
    return normalized;
  };

  const listPublicMailboxes = () =>
    loadMailboxes().map((mb) => ({
      id: mb.id,
      email: mb.email,
      displayName: mb.displayName,
      dailyLimit: mb.dailyLimit,
      sentToday: mb.sentToday,
      remainingToday: Math.max(0, mb.dailyLimit - mb.sentToday),
      status: mb.status,
      lastSentAt: mb.lastSentAt,
    }));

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
    const now = nowIso();
    const today = todayKey();
    const existing = loadMailboxes();
    const idx = existing.findIndex((m) => m.email === email);
    const nextRecord: GtmMailbox = {
      id: idx >= 0 ? existing[idx]!.id : `mb_${NodeCrypto.randomBytes(5).toString("hex")}`,
      email,
      displayName: (input.displayName ?? "").trim(),
      appPassword: cleanPass,
      smtpHost: "smtp.gmail.com",
      smtpPort: 587,
      dailyLimit,
      sentToday: idx >= 0 ? existing[idx]!.sentToday : 0,
      sentTodayDate: today,
      status: "ready",
      lastSentAt: idx >= 0 ? existing[idx]!.lastSentAt : null,
      createdAt: idx >= 0 ? existing[idx]!.createdAt : now,
    };
    const updated =
      idx >= 0
        ? existing.map((item, i) => (i === idx ? nextRecord : item))
        : [...existing, nextRecord];
    writeJsonAtomic(mailboxesPath, updated);
    return {
      ok: true,
      email: nextRecord.email,
      displayName: nextRecord.displayName,
      dailyLimit: nextRecord.dailyLimit,
      totalMailboxes: updated.length,
    };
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
        "No Gmail accounts connected yet. Ask the user for a Gmail address and Google App Password (myaccount.google.com/apppasswords), then run: node openbua.mjs mail add-gmail EMAIL APP_PASSWORD",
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
      await runPythonJson(
        ["-c", SMTP_SEND_SCRIPT],
        {
          from_email: mailbox.email,
          display_name: mailbox.displayName,
          app_password: mailbox.appPassword,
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
    const history = [record, ...readJsonArray<GtmSentRecord>(historyPath)].slice(0, 200);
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
    listPublicMailboxes,
    addGmailMailbox,
    removeMailbox,
    sendEmail,
    listHistory: (limit = 20) => readJsonArray<GtmSentRecord>(historyPath).slice(0, limit),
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
