// oxlint-disable effecttsgo/node-builtin-import -- Cookie vault lives alongside Playwright's on-disk profiles outside the Effect runtime.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

export interface SharedBrowserCookie {
  readonly name: string;
  readonly value: string;
  readonly domain: string;
  readonly path: string;
  readonly expires?: number;
  readonly httpOnly?: boolean;
  readonly secure?: boolean;
  readonly sameSite?: "Strict" | "Lax" | "None";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function sanitizeSharedCookie(
  raw: unknown,
  nowSeconds?: number,
): SharedBrowserCookie | null {
  if (!isRecord(raw)) return null;
  const { name, value, domain, path, expires, httpOnly, secure, sameSite } = raw;
  if (typeof name !== "string" || !name || typeof value !== "string") return null;
  if (typeof domain !== "string" || !domain) return null;
  const cleanExpires =
    typeof expires === "number" && Number.isFinite(expires) && expires > 0 ? expires : undefined;
  if (nowSeconds !== undefined && cleanExpires !== undefined && cleanExpires <= nowSeconds) {
    return null;
  }

  const isSecure = Boolean(secure);
  const cleanSameSite =
    sameSite === "Strict" || sameSite === "Lax" || (sameSite === "None" && isSecure)
      ? sameSite
      : undefined;

  return {
    name,
    value,
    domain,
    path: typeof path === "string" && path.length > 0 ? path : "/",
    ...(cleanExpires !== undefined ? { expires: cleanExpires } : {}),
    httpOnly: Boolean(httpOnly),
    secure: isSecure,
    ...(cleanSameSite !== undefined ? { sameSite: cleanSameSite } : {}),
  };
}

export function mergeSharedCookies(
  existing: readonly unknown[],
  incoming: readonly unknown[],
  nowSeconds?: number,
): SharedBrowserCookie[] {
  const byKey = new Map<string, SharedBrowserCookie>();
  const ingest = (items: readonly unknown[]) => {
    for (const item of items) {
      const clean = sanitizeSharedCookie(item, nowSeconds);
      if (!clean) continue;
      byKey.set(`${clean.domain}\0${clean.path}\0${clean.name}`, clean);
    }
  };
  ingest(existing);
  ingest(incoming);
  return [...byKey.values()];
}

export function readSharedCookies(vaultPath: string, nowSeconds?: number): SharedBrowserCookie[] {
  if (!NodeFS.existsSync(vaultPath)) return [];
  try {
    const parsed: unknown = JSON.parse(NodeFS.readFileSync(vaultPath, "utf8"));
    if (!Array.isArray(parsed)) return [];
    return mergeSharedCookies([], parsed, nowSeconds);
  } catch {
    return [];
  }
}

export function writeSharedCookies(
  vaultPath: string,
  cookies: readonly SharedBrowserCookie[],
): void {
  NodeFS.mkdirSync(NodePath.dirname(vaultPath), { recursive: true });
  const tmpPath = `${vaultPath}.tmp-${process.pid}-${NodeCrypto.randomUUID()}`;
  NodeFS.writeFileSync(tmpPath, JSON.stringify(cookies), { encoding: "utf8", mode: 0o600 });
  NodeFS.renameSync(tmpPath, vaultPath);
}

export function mergeIntoSharedCookiesVault(
  vaultPath: string,
  incoming: readonly unknown[],
  nowSeconds?: number,
): SharedBrowserCookie[] {
  const existing = readSharedCookies(vaultPath, nowSeconds);
  const merged = mergeSharedCookies(existing, incoming, nowSeconds);
  writeSharedCookies(vaultPath, merged);
  return merged;
}

export function resolveWslSharedCookiesVaultPath(isWindows: boolean): string | null {
  if (!isWindows) return null;
  const distros = ["Ubuntu", "Ubuntu-24.04", "Ubuntu-22.04", "Debian"];
  for (const distro of distros) {
    const homeRoot = `\\\\wsl.localhost\\${distro}\\home`;
    try {
      if (!NodeFS.existsSync(homeRoot)) continue;
      for (const user of NodeFS.readdirSync(homeRoot)) {
        const candidate = NodePath.join(
          homeRoot,
          user,
          ".agent-gui-terminal",
          "profiles",
          "master",
          "shared-cookies.json",
        );
        if (NodeFS.existsSync(NodePath.dirname(candidate))) {
          return candidate;
        }
      }
    } catch {
      continue;
    }
  }
  return null;
}

export function syncCookiesBidirectional(
  localVaultPath: string,
  incoming: readonly unknown[],
  nowSeconds?: number,
  isWindows = false,
): SharedBrowserCookie[] {
  const wslVault = resolveWslSharedCookiesVaultPath(isWindows);
  const localExisting = readSharedCookies(localVaultPath, nowSeconds);
  const wslExisting = wslVault ? readSharedCookies(wslVault, nowSeconds) : [];
  const merged = mergeSharedCookies([...wslExisting, ...localExisting], incoming, nowSeconds);
  writeSharedCookies(localVaultPath, merged);
  if (wslVault) {
    try {
      writeSharedCookies(wslVault, merged);
    } catch {
      // Ignore transient WSL filesystem unavailability.
    }
  }
  return merged;
}
