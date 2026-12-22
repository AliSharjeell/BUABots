// oxlint-disable effecttsgo/node-builtin-import -- Lead Finder persistence, CSV export, and GTMApp Python engine bridge run at the adapter boundary.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

export interface LeadItem {
  readonly id: string;
  readonly fullName: string;
  readonly company: string;
  readonly domain: string;
  readonly title: string;
  readonly email: string;
  readonly verdict: string;
  readonly phone: string;
  readonly icpScore: number;
  readonly industry: string;
  readonly region: string;
  readonly website: string;
  readonly profileUrl: string;
  readonly about: string;
  readonly addedAt: string;
}

export interface LeadChatMessage {
  readonly id: string;
  readonly role: "user" | "assistant";
  readonly content: string;
  readonly createdAt: string;
}

export interface LeadJobState {
  readonly status: "idle" | "running" | "completed" | "stopped" | "error";
  readonly targetCount: number;
  readonly foundCount: number;
  readonly verifiedCount: number;
  readonly phoneCount: number;
  readonly phase: string;
  readonly error: string | null;
  readonly startedAt: string | null;
  readonly updatedAt: string | null;
}

export interface LeadTab {
  readonly id: string;
  readonly title: string;
  readonly query: string;
  readonly linkedEnvironmentId?: string | null;
  readonly linkedProjectId?: string | null;
  readonly linkedThreadId?: string | null;
  readonly messages: ReadonlyArray<LeadChatMessage>;
  readonly leads: ReadonlyArray<LeadItem>;
  readonly job: LeadJobState;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface LeadFinderWorkspaceInfo {
  readonly workspacePath: string;
  readonly linkedEnvironmentId: string | null;
  readonly linkedProjectId: string | null;
  readonly linkedThreadId: string | null;
}

export interface ParsedLeadPrompt {
  readonly industry: string;
  readonly region: string;
  readonly targetCount: number;
  readonly suggestedTitle: string;
}

const REGION_ABBREVIATIONS: Record<string, string> = {
  sf: "San Francisco",
  nyc: "New York",
  ny: "New York",
  la: "Los Angeles",
  uk: "United Kingdom",
  us: "United States",
  usa: "United States",
  uae: "United Arab Emirates",
  dc: "Washington DC",
};

function titleCase(text: string): string {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((word) =>
      word.length <= 3 && word === word.toUpperCase()
        ? word
        : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
    )
    .join(" ");
}

export function parseLeadPrompt(rawPrompt: string): ParsedLeadPrompt {
  const cleaned = rawPrompt
    .replace(/\s+/g, " ")
    .replace(/[?!.]+$/g, "")
    .trim();

  const countMatch = /\b(\d{1,4})\b/.exec(cleaned);
  const parsedCount = countMatch ? Number.parseInt(countMatch[1]!, 10) : 25;
  const targetCount = Math.max(1, Math.min(500, Number.isFinite(parsedCount) ? parsedCount : 25));

  let working = cleaned
    .replace(
      /^(?:please\s+)?(?:can\s+you\s+|could\s+you\s+)?(?:find|get|search|discover|scrape|fetch|pull|generate|build|give\s+me|look\s+for)\s+(?:me\s+)?/i,
      "",
    )
    .replace(/\bwith\s+(?:verified\s+)?(?:emails?|phones?|phone\s+numbers?|contacts?)[\s\S]*$/i, "")
    .replace(/\b\d{1,4}\b/, "")
    .replace(/\b(?:leads?|contacts?|prospects?|list\s+of)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  let region = "United States";
  const regionMatch = /\b(?:in|from|based\s+in|around|near|located\s+in)\s+([^,;]+)$/i.exec(
    working,
  );
  if (regionMatch?.[1]) {
    const rawRegion = regionMatch[1].trim();
    const mapped = REGION_ABBREVIATIONS[rawRegion.toLowerCase()];
    region = mapped ?? titleCase(rawRegion);
    working = working.slice(0, regionMatch.index).trim();
  }

  const industry = working || "B2B companies";
  const shortRegion = region === "United States" ? "" : `${region} `;
  const suggestedTitle = `${shortRegion}${titleCase(industry)}`.trim().slice(0, 38) || "Lead List";

  return {
    industry,
    region,
    targetCount,
    suggestedTitle,
  };
}

function buildQueryVariations(
  industry: string,
  region: string,
): ReadonlyArray<{
  readonly industry: string;
  readonly region: string;
}> {
  const base = industry.trim();
  const lower = base.toLowerCase();
  const variants: Array<{ readonly industry: string; readonly region: string }> = [
    { industry: base, region },
  ];

  if (/\binvestor|vc|venture|angel|fund/i.test(lower)) {
    variants.push(
      { industry: `${base} venture capital firms`, region },
      { industry: `seed investors and VC funds`, region },
      { industry: `early stage venture capital`, region },
      { industry: `angel investor groups`, region },
      { industry: `startup investment firms`, region },
      { industry: `growth equity investors`, region },
      { industry: `micro VC funds`, region },
      { industry: `institutional investors`, region },
    );
  } else {
    variants.push(
      { industry: `${base} agencies`, region },
      { industry: `${base} companies`, region },
      { industry: `${base} firms`, region },
      { industry: `top ${base}`, region },
      { industry: `B2B ${base}`, region },
      { industry: `${base} services`, region },
      { industry: `${base} startups`, region },
      { industry: `${base} founders`, region },
    );
  }

  return variants;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvFromLeads(leads: ReadonlyArray<LeadItem>): string {
  const headers = [
    "Full Name",
    "Company",
    "Domain",
    "Title",
    "Email",
    "Email Verdict",
    "Phone",
    "Profile URL",
    "About / Why Chosen",
    "ICP Score",
    "Industry",
    "Region",
    "Website",
  ];
  const lines = [headers.join(",")];
  for (const lead of leads) {
    lines.push(
      [
        lead.fullName,
        lead.company,
        lead.domain,
        lead.title,
        lead.email,
        lead.verdict,
        lead.phone,
        lead.profileUrl,
        lead.about,
        lead.icpScore,
        lead.industry,
        lead.region,
        lead.website,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return lines.join("\r\n");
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
  NodeFS.writeFileSync(tmp, JSON.stringify(value, null, 2), { encoding: "utf8" });
  NodeFS.renameSync(tmp, filePath);
}

function resolveGtmRunnerPath(): string | null {
  const candidates = [
    process.env.GTMAPP_DIR || null,
    process.env.GTMAPP_ENGINES_DIR ? NodePath.dirname(process.env.GTMAPP_ENGINES_DIR) : null,
    "C:\\AppsNew\\GTMApp",
    NodePath.resolve(process.cwd(), "..", "GTMApp"),
  ].filter((item): item is string => Boolean(item));
  for (const cand of candidates) {
    const runner = NodePath.join(cand, "engines", "runner.py");
    if (NodeFS.existsSync(runner)) return runner;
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
        reject(new Error(`Lead engine timed out after ${timeoutMs}ms`));
        return;
      }
      const trimmed = stdout.trim();
      if (!trimmed) {
        reject(new Error(`Lead engine exited ${code}: ${stderr.slice(0, 300)}`));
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
          reject(new Error(parsed.error || "Lead engine error"));
          return;
        }
        resolve((parsed.data !== undefined ? parsed.data : parsed) as T);
      } catch (err) {
        reject(new Error(`Invalid JSON from lead engine: ${String(err)}`));
      }
    });
    child.stdin.write(JSON.stringify(stdinPayload));
    child.stdin.end();
  });
}

const PHONE_SCRAPE_SCRIPT = `
import concurrent.futures, json, re, sys, urllib.request

payload = json.loads(sys.stdin.read())
domains = [str(d).strip().lower() for d in (payload.get("domains") or []) if d]

TEL_RE = re.compile(r'href=["\\']tel:([^"\\']+)["\\']', re.I)
PHONE_RE = re.compile(r'(?:\\+?1[\\s.-]?)?\\(?([2-9]\\d{2})\\)?[\\s.-]?([2-9]\\d{2})[\\s.-]?(\\d{4})')
INTL_RE = re.compile(r'\\+[1-9]\\d{0,2}[\\s.-]?\\(?\\d{2,4}\\)?[\\s.-]?\\d{3,4}[\\s.-]?\\d{3,4}')

def clean_phone(raw):
    digits = re.sub(r'\\D', '', raw)
    if len(digits) < 10 or len(digits) > 15:
        return ""
    if len(set(digits)) <= 2:
        return ""
    if len(digits) == 10:
        return f"({digits[:3]}) {digits[3:6]}-{digits[6:]}"
    if len(digits) == 11 and digits.startswith("1"):
        return f"+1 ({digits[1:4]}) {digits[4:7]}-{digits[7:]}"
    return raw.strip()

def fetch_text(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; BUASpaces/1.0)"})
    with urllib.request.urlopen(req, timeout=5) as resp:
        return resp.read(160000).decode("utf-8", errors="ignore")

def find_phone(domain):
    for path in ("", "/contact", "/contact-us"):
        try:
            html = fetch_text(f"https://{domain}{path}")
        except Exception:
            continue
        for match in TEL_RE.findall(html):
            p = clean_phone(match)
            if p:
                return p
        text = re.sub(r'<script[\\s\\S]*?</script>|<style[\\s\\S]*?</style>|<[^>]+>', ' ', html, flags=re.I)
        m = PHONE_RE.search(text)
        if m:
            p = clean_phone(m.group(0))
            if p:
                return p
        m2 = INTL_RE.search(text)
        if m2:
            p = clean_phone(m2.group(0))
            if p:
                return p
    return ""

results = {}
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
    futs = {pool.submit(find_phone, d): d for d in domains}
    for fut in concurrent.futures.as_completed(futs):
        d = futs[fut]
        try:
            results[d] = fut.result()
        except Exception:
            results[d] = ""

print(json.dumps({"ok": True, "data": results}))
`;

interface RawPipelineLead {
  readonly company?: string;
  readonly domain?: string;
  readonly industry?: string;
  readonly region?: string;
  readonly contact_name?: string;
  readonly contact_title?: string;
  readonly email?: string;
  readonly phone?: string;
  readonly icp_score?: number;
  readonly verdict?: { readonly verdict?: string } | string | null;
  readonly audit?: {
    readonly contact?: {
      readonly name?: string;
      readonly role?: string;
      readonly title?: string;
      readonly email?: string;
      readonly phone?: string;
    };
  };
}

function emptyJobState(): LeadJobState {
  return {
    status: "idle",
    targetCount: 0,
    foundCount: 0,
    verifiedCount: 0,
    phoneCount: 0,
    phase: "",
    error: null,
    startedAt: null,
    updatedAt: null,
  };
}

function summarizeLeadCounts(leads: ReadonlyArray<LeadItem>) {
  let verifiedCount = 0;
  let phoneCount = 0;
  for (const lead of leads) {
    if (lead.verdict === "SEND" || lead.verdict === "PLAUSIBLE" || lead.verdict === "CATCHALL") {
      verifiedCount += 1;
    }
    if (lead.phone.trim()) {
      phoneCount += 1;
    }
  }
  return { foundCount: leads.length, verifiedCount, phoneCount };
}

function normalizeDomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0]!;
}

export function extractVerdictString(rawVerdict: unknown, hasEmail: boolean): string {
  if (rawVerdict && typeof rawVerdict === "object") {
    const obj = rawVerdict as Record<string, unknown>;
    const nested = obj.verdict ?? obj.status ?? obj.result ?? obj.best_verdict;
    if (nested && nested !== rawVerdict) {
      return extractVerdictString(nested, hasEmail);
    }
    return hasEmail ? "UNKNOWN" : "NONE";
  }
  const text = String(rawVerdict ?? "")
    .trim()
    .toUpperCase();
  if (!text || text === "[OBJECT OBJECT]" || text === "UNDEFINED" || text === "NULL") {
    return hasEmail ? "UNKNOWN" : "NONE";
  }
  return text;
}

export function createLeadFinderStore(
  stateDir: string,
  nowIso: () => string,
  options?: {
    readonly serverPort?: number;
    readonly runBatch?: (input: {
      readonly industry: string;
      readonly region: string;
      readonly limit: number;
      readonly existingDomains: ReadonlyArray<string>;
    }) => Promise<ReadonlyArray<RawPipelineLead>>;
    readonly scrapePhones?: (domains: ReadonlyArray<string>) => Promise<Record<string, string>>;
  },
) {
  const tabsPath = NodePath.join(stateDir, "lead-finder-tabs.json");
  const workspaceMetaPath = NodePath.join(stateDir, "lead-finder-workspace.json");
  const workspacePath = NodePath.join(stateDir, "lead-finder-workspace");
  const tokenPath = NodePath.join(workspacePath, ".lead-finder-token");
  const serverPort = options?.serverPort ?? 3773;
  const activeRunTokens = new Map<string, string>();

  const ensureAccessToken = (): string => {
    NodeFS.mkdirSync(workspacePath, { recursive: true });
    if (NodeFS.existsSync(tokenPath)) {
      const existing = NodeFS.readFileSync(tokenPath, "utf8").trim();
      if (existing.length >= 16) return existing;
    }
    const fresh = NodeCrypto.randomBytes(24).toString("hex");
    NodeFS.writeFileSync(tokenPath, fresh, { encoding: "utf8", mode: 0o600 });
    return fresh;
  };

  const canAccessWithToken = (provided: string | undefined): boolean => {
    if (!provided) return false;
    const expected = ensureAccessToken();
    const a = Buffer.from(provided.trim());
    const b = Buffer.from(expected);
    return a.length === b.length && NodeCrypto.timingSafeEqual(a, b);
  };

  const ensureWorkspaceFiles = (): LeadFinderWorkspaceInfo => {
    ensureAccessToken();
    const cliSource = [
      'import fs from "node:fs";',
      'import path from "node:path";',
      'import { fileURLToPath } from "node:url";',
      "",
      "const __dirname = path.dirname(fileURLToPath(import.meta.url));",
      'const token = fs.readFileSync(path.join(__dirname, ".lead-finder-token"), "utf8").trim();',
      `const base = process.env.BUABOT_API_BASE || "http://127.0.0.1:${serverPort}/api/buabot";`,
      "",
      "async function req(p, method = 'GET', body = undefined) {",
      "  const res = await fetch(base + p, {",
      "    method,",
      "    headers: {",
      '      "x-lead-finder-token": token,',
      '      ...(body !== undefined ? { "content-type": "application/json" } : {}),',
      "    },",
      "    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),",
      "  });",
      "  const data = await res.json().catch(() => ({}));",
      '  if (!res.ok) throw new Error(data.error || "HTTP " + res.status);',
      "  return data;",
      "}",
      "",
      "const args = process.argv.slice(2);",
      "const cmd = args[0];",
      "const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };",
      "",
      'if (cmd === "tabs") {',
      '  const data = await req("/leads/tabs");',
      "  console.log(JSON.stringify(data.tabs.map((t) => ({ id: t.id, title: t.title, count: t.leads.length, status: t.job.status })), null, 2));",
      '} else if (cmd === "add") {',
      '  const tabId = flag("--tab");',
      '  const file = flag("--file");',
      '  const raw = file ? fs.readFileSync(file, "utf8") : flag("--json");',
      '  if (!tabId || !raw) throw new Error("Usage: node leads-cli.mjs add --tab <tabId> (--json [...] | --file leads.json)");',
      "  const leads = JSON.parse(raw);",
      '  const title = flag("--title");',
      '  const data = await req(`/leads/tabs/${encodeURIComponent(tabId)}/leads/bulk`, "POST", { leads, ...(title ? { title } : {}) });',
      "  console.log(JSON.stringify({ ok: true, added: data.added, total: data.tab.leads.length, verified: data.tab.job.verifiedCount, phones: data.tab.job.phoneCount }));",
      '} else if (cmd === "progress") {',
      '  const tabId = flag("--tab");',
      '  if (!tabId) throw new Error("Usage: node leads-cli.mjs progress --tab <tabId> --status running --target 50 --phase \\"...\\"");',
      '  const status = flag("--status");',
      '  const targetRaw = flag("--target");',
      '  const phase = flag("--phase");',
      '  const data = await req(`/leads/tabs/${encodeURIComponent(tabId)}/progress`, "POST", {',
      "    ...(status ? { status } : {}),",
      "    ...(targetRaw ? { targetCount: Number(targetRaw) } : {}),",
      "    ...(phase !== undefined ? { phase } : {}),",
      "  });",
      "  console.log(JSON.stringify({ ok: true, job: data.tab.job }));",
      '} else if (cmd === "verify-email") {',
      "  const email = args[1];",
      '  if (!email) throw new Error("Usage: node leads-cli.mjs verify-email user@domain.com");',
      '  console.log(JSON.stringify(await req("/leads/tools/verify-email", "POST", { email }), null, 2));',
      '} else if (cmd === "discover-emails") {',
      "  const domain = args[1];",
      '  const personName = args[2] || "";',
      '  if (!domain) throw new Error("Usage: node leads-cli.mjs discover-emails domain.com \\"Jane Doe\\"");',
      '  console.log(JSON.stringify(await req("/leads/tools/discover-emails", "POST", { domain, personName }), null, 2));',
      '} else if (cmd === "phones") {',
      "  const domains = args.slice(1).filter(Boolean);",
      '  if (!domains.length) throw new Error("Usage: node leads-cli.mjs phones domain1.com domain2.com");',
      '  console.log(JSON.stringify(await req("/leads/tools/scrape-phones", "POST", { domains }), null, 2));',
      "} else {",
      '  console.error("Commands: tabs | add | progress | verify-email | discover-emails | phones");',
      "  process.exit(1);",
      "}",
      "",
    ].join("\n");

    const instructions = [
      "# BUA Spaces Lead Finder Agent",
      "",
      "You are the Lead Finder agent inside BUA Spaces. The user is viewing a live Leads Table on the right side of this split screen.",
      "Whenever you find leads, stream them straight into the live table using `node leads-cli.mjs` in this workspace.",
      "",
      "## Workflow",
      "1. Run `node leads-cli.mjs tabs` to get the target tab ID (unless the user specifies one).",
      '2. Mark progress right away: `node leads-cli.mjs progress --tab <tabId> --status running --target <N> --phase "Searching web sources..."`.',
      "3. Discover REAL companies and decision-makers matching the user's request (using web search, curl/Python scraping, directories, VC/company sites, or `C:\\AppsNew\\GTMApp\\engines\\runner.py`). Never fabricate emails or people.",
      "4. Enrich every lead with:",
      '   - Verified email via Verdict SMTP: `node leads-cli.mjs discover-emails <domain> "<Full Name>"` or `node leads-cli.mjs verify-email <email>` (pass the string verdict like `"SEND"`, `"PLAUSIBLE"`, `"CATCHALL"`, `"RISKY"`, `"UNKNOWN"`, never a nested object)',
      "   - Phone number via website scrape: `node leads-cli.mjs phones <domain1> <domain2> ...`",
      "   - Profile link (`profileUrl`): LinkedIn, X, Crunchbase, or official firm/team bio URL",
      "   - About / why chosen (`about`): concise 1-2 sentence summary explaining who they are and WHY they fit the user's request",
      "5. Stream leads into the live table in batches of 5-15 as you find them so the user watches rows appear in real time:",
      '   `node leads-cli.mjs add --tab <tabId> --title "SF Investors" --file batch.json`',
      "   Each item in the JSON array supports:",
      '   `{ "fullName": "...", "company": "...", "domain": "...", "title": "...", "email": "...", "verdict": "SEND|PLAUSIBLE|CATCHALL|RISKY|UNKNOWN", "phone": "...", "profileUrl": "https://linkedin.com/in/...", "about": "Partner focusing on seed AI/dev-tools in SF; led ...", "icpScore": 85, "industry": "...", "region": "..." }`',
      '6. When finished, mark complete: `node leads-cli.mjs progress --tab <tabId> --status completed --phase "Completed"`.',
      "",
    ].join("\n");

    NodeFS.writeFileSync(NodePath.join(workspacePath, "leads-cli.mjs"), cliSource, "utf8");
    NodeFS.writeFileSync(NodePath.join(workspacePath, "AGENTS.md"), instructions, "utf8");
    NodeFS.writeFileSync(NodePath.join(workspacePath, "CLAUDE.md"), instructions, "utf8");

    const meta = readJson<Partial<LeadFinderWorkspaceInfo>>(workspaceMetaPath, {});
    return {
      workspacePath,
      linkedEnvironmentId: meta.linkedEnvironmentId ?? null,
      linkedProjectId: meta.linkedProjectId ?? null,
      linkedThreadId: meta.linkedThreadId ?? null,
    };
  };

  const updateWorkspaceMeta = (patch: {
    readonly linkedEnvironmentId?: string | null;
    readonly linkedProjectId?: string | null;
    readonly linkedThreadId?: string | null;
  }): LeadFinderWorkspaceInfo => {
    const current = ensureWorkspaceFiles();
    const next: LeadFinderWorkspaceInfo = {
      workspacePath: current.workspacePath,
      linkedEnvironmentId:
        patch.linkedEnvironmentId !== undefined
          ? patch.linkedEnvironmentId
          : current.linkedEnvironmentId,
      linkedProjectId:
        patch.linkedProjectId !== undefined ? patch.linkedProjectId : current.linkedProjectId,
      linkedThreadId:
        patch.linkedThreadId !== undefined ? patch.linkedThreadId : current.linkedThreadId,
    };
    writeJsonAtomic(workspaceMetaPath, next);
    return next;
  };

  const loadTabs = (): LeadTab[] => {
    const raw = readJson<LeadTab[]>(tabsPath, []);
    if (!Array.isArray(raw) || raw.length === 0) {
      const now = nowIso();
      const initial: LeadTab = {
        id: `lt_${NodeCrypto.randomBytes(4).toString("hex")}`,
        title: "Lead List 1",
        query: "",
        messages: [],
        leads: [],
        job: emptyJobState(),
        createdAt: now,
        updatedAt: now,
      };
      writeJsonAtomic(tabsPath, [initial]);
      return [initial];
    }
    return raw.map((tab) => {
      const normalizedLeads = (tab.leads ?? []).map((lead) => ({
        ...lead,
        verdict: extractVerdictString(lead.verdict, Boolean(lead.email)),
        profileUrl: lead.profileUrl ?? "",
        about: lead.about ?? "",
      }));
      const isLive = activeRunTokens.has(tab.id);
      const baseTab: LeadTab = {
        ...tab,
        linkedEnvironmentId: tab.linkedEnvironmentId ?? null,
        linkedProjectId: tab.linkedProjectId ?? null,
        linkedThreadId: tab.linkedThreadId ?? null,
        leads: normalizedLeads,
      };
      if (baseTab.job.status === "running" && !isLive) {
        return {
          ...baseTab,
          job: {
            ...baseTab.job,
            status: "stopped",
            phase: "Paused after server restart",
          },
        };
      }
      return baseTab;
    });
  };

  const saveTabs = (tabs: ReadonlyArray<LeadTab>) => {
    writeJsonAtomic(tabsPath, tabs);
  };

  const updateTab = (tabId: string, updater: (tab: LeadTab) => LeadTab): LeadTab | null => {
    const tabs = loadTabs();
    const idx = tabs.findIndex((t) => t.id === tabId);
    if (idx < 0) return null;
    const nextTab = updater(tabs[idx]!);
    const nextTabs = tabs.map((t, i) => (i === idx ? nextTab : t));
    saveTabs(nextTabs);
    return nextTab;
  };

  const listTabs = (): ReadonlyArray<LeadTab> => loadTabs();

  const createTab = (title?: string): LeadTab => {
    const tabs = loadTabs();
    const now = nowIso();
    const cleanTitle = (title ?? "").trim() || `Lead List ${tabs.length + 1}`;
    const created: LeadTab = {
      id: `lt_${NodeCrypto.randomBytes(4).toString("hex")}`,
      title: cleanTitle,
      query: "",
      messages: [],
      leads: [],
      job: emptyJobState(),
      createdAt: now,
      updatedAt: now,
    };
    saveTabs([...tabs, created]);
    return created;
  };

  const renameTab = (tabId: string, title: string): LeadTab => {
    const clean = title.trim();
    if (!clean) throw new Error("Tab title cannot be empty.");
    const updated = updateTab(tabId, (tab) => ({
      ...tab,
      title: clean.slice(0, 60),
      updatedAt: nowIso(),
    }));
    if (!updated) throw new Error(`Lead tab '${tabId}' not found.`);
    return updated;
  };

  const linkTabThread = (
    tabId: string,
    link: {
      readonly linkedEnvironmentId?: string | null;
      readonly linkedProjectId?: string | null;
      readonly linkedThreadId?: string | null;
    },
  ): LeadTab => {
    const updated = updateTab(tabId, (tab) => ({
      ...tab,
      linkedEnvironmentId:
        link.linkedEnvironmentId !== undefined
          ? link.linkedEnvironmentId
          : (tab.linkedEnvironmentId ?? null),
      linkedProjectId:
        link.linkedProjectId !== undefined ? link.linkedProjectId : (tab.linkedProjectId ?? null),
      linkedThreadId:
        link.linkedThreadId !== undefined ? link.linkedThreadId : (tab.linkedThreadId ?? null),
      updatedAt: nowIso(),
    }));
    if (!updated) throw new Error(`Lead tab '${tabId}' not found.`);
    return updated;
  };

  const deleteTab = (tabId: string): ReadonlyArray<LeadTab> => {
    activeRunTokens.delete(tabId);
    const remaining = loadTabs().filter((t) => t.id !== tabId);
    if (remaining.length === 0) {
      const now = nowIso();
      const fresh: LeadTab = {
        id: `lt_${NodeCrypto.randomBytes(4).toString("hex")}`,
        title: "Lead List 1",
        query: "",
        messages: [],
        leads: [],
        job: emptyJobState(),
        createdAt: now,
        updatedAt: now,
      };
      saveTabs([fresh]);
      return [fresh];
    }
    saveTabs(remaining);
    return remaining;
  };

  const deleteLead = (tabId: string, leadId: string): LeadTab => {
    const updated = updateTab(tabId, (tab) => {
      const nextLeads = tab.leads.filter((l) => l.id !== leadId);
      const counts = summarizeLeadCounts(nextLeads);
      return {
        ...tab,
        leads: nextLeads,
        job: { ...tab.job, ...counts, updatedAt: nowIso() },
        updatedAt: nowIso(),
      };
    });
    if (!updated) throw new Error(`Lead tab '${tabId}' not found.`);
    return updated;
  };

  const stopJob = (tabId: string): LeadTab => {
    activeRunTokens.delete(tabId);
    const updated = updateTab(tabId, (tab) => {
      const now = nowIso();
      const counts = summarizeLeadCounts(tab.leads);
      return {
        ...tab,
        job: {
          ...tab.job,
          ...counts,
          status: "stopped",
          phase: `Stopped with ${counts.foundCount} leads`,
          updatedAt: now,
        },
        updatedAt: now,
      };
    });
    if (!updated) throw new Error(`Lead tab '${tabId}' not found.`);
    return updated;
  };

  const defaultRunBatch = async (input: {
    readonly industry: string;
    readonly region: string;
    readonly limit: number;
    readonly existingDomains: ReadonlyArray<string>;
  }): Promise<ReadonlyArray<RawPipelineLead>> => {
    const runner = resolveGtmRunnerPath();
    if (!runner) {
      throw new Error(
        "GTMApp Python engine (engines/runner.py) not found. Keep C:\\AppsNew\\GTMApp installed or set GTMAPP_DIR.",
      );
    }
    const result = await runPythonJson<{ readonly leads?: ReadonlyArray<RawPipelineLead> }>(
      [runner, "opengtm_pipeline"],
      {
        industry: input.industry,
        region: input.region,
        limit: input.limit,
        existing_domains: input.existingDomains,
        research: true,
        verify: true,
      },
      140_000,
    );
    return Array.isArray(result.leads) ? result.leads : [];
  };

  const defaultScrapePhones = async (
    domains: ReadonlyArray<string>,
  ): Promise<Record<string, string>> => {
    if (domains.length === 0) return {};
    try {
      return await runPythonJson<Record<string, string>>(
        ["-c", PHONE_SCRAPE_SCRIPT],
        { domains },
        25_000,
      );
    } catch {
      return {};
    }
  };

  const runBatchFn = options?.runBatch ?? defaultRunBatch;
  const scrapePhonesFn = options?.scrapePhones ?? defaultScrapePhones;

  const runDiscoveryLoop = async (
    tabId: string,
    runToken: string,
    parsed: ParsedLeadPrompt,
  ): Promise<void> => {
    const variations = buildQueryVariations(parsed.industry, parsed.region);
    let variationIdx = 0;
    let emptyStreak = 0;

    try {
      while (activeRunTokens.get(tabId) === runToken) {
        const currentTab = loadTabs().find((t) => t.id === tabId);
        if (!currentTab) break;

        const remaining = parsed.targetCount - currentTab.leads.length;
        if (remaining <= 0) {
          const now = nowIso();
          const counts = summarizeLeadCounts(currentTab.leads);
          updateTab(tabId, (tab) => ({
            ...tab,
            job: {
              ...tab.job,
              ...counts,
              status: "completed",
              phase: `Completed ${counts.foundCount} / ${parsed.targetCount} leads`,
              updatedAt: now,
            },
            messages: [
              ...tab.messages,
              {
                id: `lm_${NodeCrypto.randomBytes(4).toString("hex")}`,
                role: "assistant",
                content: `Done! Found ${counts.foundCount} leads (${counts.verifiedCount} verified emails, ${counts.phoneCount} phone numbers). Click "Share to Bot" to hand this list off.`,
                createdAt: now,
              },
            ],
            updatedAt: now,
          }));
          break;
        }

        const batchLimit = Math.min(12, remaining);
        const variant = variations[variationIdx % variations.length]!;
        variationIdx += 1;

        const existingDomains = currentTab.leads.map((l) => l.domain).filter(Boolean);
        updateTab(tabId, (tab) => ({
          ...tab,
          job: {
            ...tab.job,
            phase: `Searching "${variant.industry}" in ${variant.region} (${tab.leads.length}/${parsed.targetCount})...`,
            updatedAt: nowIso(),
          },
        }));

        const rawLeads = await runBatchFn({
          industry: variant.industry,
          region: variant.region,
          limit: batchLimit,
          existingDomains,
        });

        if (activeRunTokens.get(tabId) !== runToken) break;

        const domainsForPhones = rawLeads
          .map((item) => normalizeDomain(item.domain ?? ""))
          .filter((d) => Boolean(d) && !existingDomains.includes(d));

        const phoneMap =
          domainsForPhones.length > 0
            ? (updateTab(tabId, (tab) => ({
                ...tab,
                job: {
                  ...tab.job,
                  phase: `Verifying emails & extracting phone numbers for ${domainsForPhones.length} companies...`,
                  updatedAt: nowIso(),
                },
              })),
              await scrapePhonesFn(domainsForPhones))
            : {};

        if (activeRunTokens.get(tabId) !== runToken) break;

        const now = nowIso();
        let addedThisBatch = 0;

        updateTab(tabId, (tab) => {
          const seenDomains = new Set(tab.leads.map((l) => l.domain.toLowerCase()));
          const seenEmails = new Set(tab.leads.map((l) => l.email.toLowerCase()).filter(Boolean));
          const fresh: LeadItem[] = [];

          for (const raw of rawLeads) {
            const domain = normalizeDomain(raw.domain ?? "");
            const email = (raw.email ?? raw.audit?.contact?.email ?? "").trim().toLowerCase();
            if (!domain && !email) continue;
            if (domain && seenDomains.has(domain)) continue;
            if (email && seenEmails.has(email)) continue;

            const verdictVal = extractVerdictString(raw.verdict, Boolean(email));
            const phone = (
              raw.phone ??
              raw.audit?.contact?.phone ??
              (domain ? phoneMap[domain] : "") ??
              ""
            ).trim();

            const item: LeadItem = {
              id: `ld_${NodeCrypto.randomBytes(4).toString("hex")}`,
              fullName: (raw.contact_name ?? raw.audit?.contact?.name ?? "").trim(),
              company: (raw.company ?? domain).trim(),
              domain,
              title: (
                raw.contact_title ??
                raw.audit?.contact?.role ??
                raw.audit?.contact?.title ??
                ""
              ).trim(),
              email,
              verdict: verdictVal,
              phone,
              icpScore: Math.max(0, Math.min(100, Math.round(Number(raw.icp_score ?? 50) || 50))),
              industry: (raw.industry ?? parsed.industry).trim(),
              region: (raw.region ?? parsed.region).trim(),
              website: domain ? `https://${domain}` : "",
              profileUrl: "",
              about: "",
              addedAt: now,
            };

            if (domain) seenDomains.add(domain);
            if (email) seenEmails.add(email);
            fresh.push(item);
          }

          addedThisBatch = fresh.length;
          const nextLeads = [...tab.leads, ...fresh].slice(0, parsed.targetCount);
          const counts = summarizeLeadCounts(nextLeads);
          return {
            ...tab,
            leads: nextLeads,
            job: {
              ...tab.job,
              ...counts,
              phase: `Found ${counts.foundCount} / ${parsed.targetCount} leads (${counts.verifiedCount} verified, ${counts.phoneCount} phones)`,
              updatedAt: now,
            },
            updatedAt: now,
          };
        });

        if (addedThisBatch === 0) {
          emptyStreak += 1;
          if (emptyStreak >= 3 || variationIdx >= variations.length) {
            const doneTab = loadTabs().find((t) => t.id === tabId);
            const counts = summarizeLeadCounts(doneTab?.leads ?? []);
            const finishIso = nowIso();
            updateTab(tabId, (tab) => ({
              ...tab,
              job: {
                ...tab.job,
                ...counts,
                status: "completed",
                phase: `Finished with ${counts.foundCount} unique leads`,
                updatedAt: finishIso,
              },
              messages: [
                ...tab.messages,
                {
                  id: `lm_${NodeCrypto.randomBytes(4).toString("hex")}`,
                  role: "assistant",
                  content: `Finished scanning web sources and collected ${counts.foundCount} unique leads (${counts.verifiedCount} verified emails, ${counts.phoneCount} phones). You can refine your prompt to keep adding to this tab or click "Share to Bot".`,
                  createdAt: finishIso,
                },
              ],
              updatedAt: finishIso,
            }));
            break;
          }
        } else {
          emptyStreak = 0;
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const failIso = nowIso();
      if (activeRunTokens.get(tabId) === runToken) {
        updateTab(tabId, (tab) => {
          const counts = summarizeLeadCounts(tab.leads);
          return {
            ...tab,
            job: {
              ...tab.job,
              ...counts,
              status: "error",
              phase: "Stopped due to error",
              error: msg,
              updatedAt: failIso,
            },
            messages: [
              ...tab.messages,
              {
                id: `lm_${NodeCrypto.randomBytes(4).toString("hex")}`,
                role: "assistant",
                content: `Lead search hit an error: ${msg}`,
                createdAt: failIso,
              },
            ],
            updatedAt: failIso,
          };
        });
      }
    } finally {
      if (activeRunTokens.get(tabId) === runToken) {
        activeRunTokens.delete(tabId);
      }
    }
  };

  const submitChatPrompt = (tabId: string, prompt: string): LeadTab => {
    const trimmed = prompt.trim();
    if (!trimmed) throw new Error("Enter what leads you want to find.");
    const parsed = parseLeadPrompt(trimmed);
    const runToken = NodeCrypto.randomUUID();
    activeRunTokens.set(tabId, runToken);

    const now = nowIso();
    const updated = updateTab(tabId, (tab) => {
      const isDefaultTitle = /^Lead List \d+$/i.test(tab.title);
      const targetTotal = Math.min(
        500,
        Math.max(parsed.targetCount, tab.leads.length + parsed.targetCount),
      );
      const desiredTarget = tab.leads.length === 0 ? parsed.targetCount : targetTotal;
      const counts = summarizeLeadCounts(tab.leads);
      return {
        ...tab,
        title: isDefaultTitle ? parsed.suggestedTitle : tab.title,
        query: trimmed,
        messages: [
          ...tab.messages,
          {
            id: `lm_${NodeCrypto.randomBytes(4).toString("hex")}`,
            role: "user",
            content: trimmed,
            createdAt: now,
          },
          {
            id: `lm_${NodeCrypto.randomBytes(4).toString("hex")}`,
            role: "assistant",
            content: `Searching for ${parsed.targetCount} ${parsed.industry} in ${parsed.region} using GTMApp OpenGTM + Verdict email verification and website phone extraction...`,
            createdAt: now,
          },
        ],
        job: {
          ...counts,
          status: "running",
          targetCount: desiredTarget,
          phase: `Starting search for ${parsed.industry} in ${parsed.region}...`,
          error: null,
          startedAt: now,
          updatedAt: now,
        },
        updatedAt: now,
      };
    });
    if (!updated) {
      activeRunTokens.delete(tabId);
      throw new Error(`Lead tab '${tabId}' not found.`);
    }

    const effectiveParsed: ParsedLeadPrompt = {
      ...parsed,
      targetCount: updated.job.targetCount,
    };
    void runDiscoveryLoop(tabId, runToken, effectiveParsed);
    return updated;
  };

  const shareTabToBot = (
    tabId: string,
    bot: { readonly id: string; readonly name: string; readonly workspacePath: string },
  ) => {
    const tab = loadTabs().find((t) => t.id === tabId);
    if (!tab) throw new Error(`Lead tab '${tabId}' not found.`);
    if (tab.leads.length === 0) {
      throw new Error("This tab has no leads yet. Run a search before sharing to a bot.");
    }
    const slug =
      tab.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "leads";
    const filename = `${slug}-${tab.leads.length}.csv`;
    const leadsDir = NodePath.join(bot.workspacePath, "leads");
    NodeFS.mkdirSync(leadsDir, { recursive: true });
    const filePath = NodePath.join(leadsDir, filename);
    NodeFS.writeFileSync(filePath, buildCsvFromLeads(tab.leads), "utf8");

    const counts = summarizeLeadCounts(tab.leads);
    const previewLines = tab.leads.slice(0, 5).map((lead, idx) => {
      const parts = [
        lead.fullName || lead.company,
        lead.company && lead.fullName ? `(${lead.company})` : "",
      ].filter(Boolean);
      const contact = [lead.email || null, lead.phone || null].filter(Boolean).join(" | ");
      return `${idx + 1}. ${parts.join(" ")}${contact ? ` - ${contact}` : ""}`;
    });

    const prompt = [
      `I shared a lead list ("${tab.title}") into your workspace:`,
      `File: ${filePath}`,
      `Total leads: ${counts.foundCount} (${counts.verifiedCount} verified emails, ${counts.phoneCount} phone numbers)`,
      "",
      "Sample leads:",
      ...previewLines,
      "",
      "Please review this CSV and help me run outreach to these leads.",
    ].join("\n");

    return {
      ok: true,
      botId: bot.id,
      botName: bot.name,
      tabId: tab.id,
      tabTitle: tab.title,
      filename,
      filePath,
      count: counts.foundCount,
      verifiedCount: counts.verifiedCount,
      phoneCount: counts.phoneCount,
      prompt,
    };
  };

  const appendLeads = (
    tabId: string,
    rawItems: ReadonlyArray<Record<string, unknown>>,
    titleHint?: string,
  ): { readonly tab: LeadTab; readonly added: number } => {
    let addedCount = 0;
    const now = nowIso();
    const updated = updateTab(tabId, (tab) => {
      const seenDomains = new Set(tab.leads.map((l) => l.domain.toLowerCase()).filter(Boolean));
      const seenEmails = new Set(tab.leads.map((l) => l.email.toLowerCase()).filter(Boolean));
      const fresh: LeadItem[] = [];

      for (const raw of rawItems) {
        const domain = normalizeDomain(String(raw.domain ?? raw.website ?? ""));
        const email = String(raw.email ?? "")
          .trim()
          .toLowerCase();
        const company = String(raw.company ?? domain).trim();
        const fullName = String(raw.fullName ?? raw.full_name ?? raw.contact_name ?? "").trim();
        if (!company && !email && !fullName) continue;
        if (email && seenEmails.has(email)) continue;
        if (!email && domain && seenDomains.has(domain)) continue;

        const verdict = extractVerdictString(raw.verdict, Boolean(email));
        const profileUrl = String(
          raw.profileUrl ??
            raw.profile_url ??
            raw.linkedin ??
            raw.linkedin_url ??
            raw.profile ??
            "",
        ).trim();
        const about = String(
          raw.about ?? raw.whyChosen ?? raw.why_chosen ?? raw.reason ?? raw.bio ?? raw.notes ?? "",
        ).trim();
        const item: LeadItem = {
          id: `ld_${NodeCrypto.randomBytes(4).toString("hex")}`,
          fullName,
          company: company || domain,
          domain,
          title: String(raw.title ?? raw.contact_title ?? raw.role ?? "").trim(),
          email,
          verdict,
          phone: String(raw.phone ?? "").trim(),
          icpScore: Math.max(
            0,
            Math.min(100, Math.round(Number(raw.icpScore ?? raw.icp_score ?? 75) || 75)),
          ),
          industry: String(raw.industry ?? "").trim(),
          region: String(raw.region ?? "").trim(),
          website: String(raw.website ?? (domain ? `https://${domain}` : "")).trim(),
          profileUrl,
          about,
          addedAt: now,
        };
        if (domain) seenDomains.add(domain);
        if (email) seenEmails.add(email);
        fresh.push(item);
      }

      addedCount = fresh.length;
      const nextLeads = [...tab.leads, ...fresh];
      const counts = summarizeLeadCounts(nextLeads);
      const isDefaultTitle = /^Lead List \d+$/i.test(tab.title);
      return {
        ...tab,
        title: isDefaultTitle && titleHint?.trim() ? titleHint.trim().slice(0, 50) : tab.title,
        leads: nextLeads,
        job: {
          ...tab.job,
          ...counts,
          updatedAt: now,
        },
        updatedAt: now,
      };
    });
    if (!updated) throw new Error(`Lead tab '${tabId}' not found.`);
    return { tab: updated, added: addedCount };
  };

  const updateJobProgress = (
    tabId: string,
    patch: {
      readonly status?: LeadJobState["status"];
      readonly targetCount?: number;
      readonly phase?: string;
      readonly error?: string | null;
    },
  ): LeadTab => {
    const now = nowIso();
    const updated = updateTab(tabId, (tab) => {
      const counts = summarizeLeadCounts(tab.leads);
      return {
        ...tab,
        job: {
          ...tab.job,
          ...counts,
          ...(patch.status ? { status: patch.status } : {}),
          ...(typeof patch.targetCount === "number" && Number.isFinite(patch.targetCount)
            ? { targetCount: Math.max(0, Math.min(5000, Math.round(patch.targetCount))) }
            : {}),
          ...(patch.phase !== undefined ? { phase: patch.phase } : {}),
          ...(patch.error !== undefined ? { error: patch.error } : {}),
          startedAt: tab.job.startedAt ?? now,
          updatedAt: now,
        },
        updatedAt: now,
      };
    });
    if (!updated) throw new Error(`Lead tab '${tabId}' not found.`);
    return updated;
  };

  return {
    listTabs,
    createTab,
    renameTab,
    linkTabThread,
    deleteTab,
    deleteLead,
    appendLeads,
    updateJobProgress,
    scrapePhones: scrapePhonesFn,
    ensureWorkspace: ensureWorkspaceFiles,
    updateWorkspaceMeta,
    canAccessWithToken,
    stopJob,
    submitChatPrompt,
    shareTabToBot,
  };
}
