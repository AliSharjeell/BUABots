import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";

const aguiDir = path.resolve(import.meta.dirname, "..", "services", "agent-gui-terminal");
const platform = process.platform;

function run(command: string, args: ReadonlyArray<string>, cwd = aguiDir): void {
  const result = spawnSync(command, args, {
    cwd,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

if (platform === "win32") {
  const wslPath = execFileSync("wsl.exe", ["wslpath", "-a", aguiDir], {
    encoding: "utf8",
  }).trim();
  run("wsl.exe", [
    "bash",
    "-lc",
    `cd "${wslPath}" && bash scripts/wsl_setup.sh && bash scripts/start_daemon.sh`,
  ]);
} else if (platform === "darwin") {
  run("bash", ["scripts/macos_setup.sh"]);
} else {
  run("bash", ["scripts/linux_setup.sh"]);
  run("bash", ["scripts/start_daemon.sh"]);
}
