// oxlint-disable effecttsgo/node-builtin-import -- Local file paths are passed to Playwright's file chooser on the same host.
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

const exec = NodeUtil.promisify(NodeChildProcess.execFile);
const images = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".bmp"]);
const supported = new Set([
  ...images,
  ".pdf",
  ".zip",
  ".doc",
  ".docx",
  ".txt",
  ".csv",
  ".xlsx",
  ".pptx",
  ".json",
]);
const roots = new Map<string, string>();
async function folderPath(folder: string, workspace?: string) {
  if (folder === "workspace" && workspace) return workspace;
  if (folder !== "downloads" && folder !== "desktop")
    throw Error("Choose downloads, desktop or workspace.");
  const cached = roots.get(folder);
  if (cached) return cached;
  const name = folder === "desktop" ? "Desktop" : "Downloads";
  let dir = NodePath.join(NodeOS.homedir(), name);
  {
    const key = folder === "desktop" ? "Desktop" : "{374DE290-123F-4565-9164-39C4925E467B}";
    const result = await exec(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders').'" +
          key +
          "'",
      ],
      { windowsHide: true, timeout: 4000 },
    ).catch(() => null);
    const path = result?.stdout.trim();
    if (path && NodePath.isAbsolute(path)) dir = path;
  }
  roots.set(folder, dir);
  return dir;
}

export async function browserFiles(workspace: string | undefined, folder: string, kind: string) {
  const dir = await folderPath(folder, workspace);
  const files = (await NodeFSP.readdir(dir, { withFileTypes: true })).filter((f) => {
    const ext = NodePath.extname(f.name).toLowerCase();
    return (
      f.isFile() &&
      !f.name.startsWith(".") &&
      supported.has(ext) &&
      (kind === "all" || (kind === "image" ? images.has(ext) : ext === "." + kind))
    );
  });
  const rows = [];
  for (let start = 0; start < files.length; start += 32) {
    const batch = await Promise.all(
      files.slice(start, start + 32).map(async (f) => {
        const path = NodePath.join(dir, f.name);
        const stat = await NodeFSP.lstat(path).catch(() => null);
        return stat?.isFile()
          ? { name: f.name, path, size: stat.size, modified: stat.mtimeMs }
          : null;
      }),
    );
    for (const row of batch) if (row) rows.push(row);
  }
  return rows.sort((a, b) => b.modified - a.modified || a.name.localeCompare(b.name)).slice(0, 50);
}

export async function resolveAttachment(
  workspace: string | undefined,
  folder: string,
  name: string,
) {
  if (
    !name ||
    name !== NodePath.basename(name) ||
    /[\\/:]/.test(name) ||
    name.startsWith(".") ||
    !supported.has(NodePath.extname(name).toLowerCase())
  )
    throw Error("Choose a supported file in this folder.");
  const dir = await NodeFSP.realpath(await folderPath(folder, workspace));
  const path = NodePath.join(dir, name);
  const stat = await NodeFSP.lstat(path);
  if (!stat.isFile() || NodePath.dirname(await NodeFSP.realpath(path)) !== dir)
    throw Error("Choose a regular local file.");
  return path;
}
