import { cpSync, existsSync, mkdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR, HOME, LOG_PATH, ensureDataDir } from "./config.ts";

const LABEL = "com.zaizuole.tokman";
const PLIST = join(HOME, "Library", "LaunchAgents", `${LABEL}.plist`);
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export function install(): string {
  ensureDataDir();
  const bun = process.execPath;
  // Run from a copy on the local disk: launchd agents may not be allowed to
  // read external volumes (macOS privacy prompt), which would hang startup.
  const src = new URL("..", import.meta.url).pathname;
  const app = join(DATA_DIR, "app");
  rmSync(app, { recursive: true, force: true });
  for (const d of ["src", "web", "data", "package.json"]) cpSync(join(src, d), join(app, d), { recursive: true });
  const cli = join(app, "src", "cli.ts");
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array><string>${xml(bun)}</string><string>${xml(cli)}</string><string>daemon</string></array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>HOME</key><string>${xml(HOME)}</string>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:${xml(join(HOME, ".local/bin"))}:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>LANG</key><string>zh_CN.UTF-8</string>
  </dict>
  <key>WorkingDirectory</key><string>${xml(DATA_DIR)}</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>Nice</key><integer>10</integer>
  <key>StandardOutPath</key><string>${xml(LOG_PATH)}</string>
  <key>StandardErrorPath</key><string>${xml(LOG_PATH)}</string>
</dict>
</plist>
`;
  mkdirSync(join(HOME, "Library", "LaunchAgents"), { recursive: true });
  const uid = process.getuid?.() ?? 501;
  if (existsSync(PLIST)) {
    Bun.spawnSync(["launchctl", "bootout", `gui/${uid}/${LABEL}`]);
    // bootout returns before the old process has exited; bootstrapping too
    // early fails with "Input/output error".
    for (let i = 0; i < 60; i++) {
      if (Bun.spawnSync(["launchctl", "print", `gui/${uid}/${LABEL}`]).exitCode !== 0) break;
      Bun.sleepSync(500);
    }
  }
  writeFileSync(PLIST, plist);
  const r = Bun.spawnSync(["launchctl", "bootstrap", `gui/${uid}`, PLIST], { stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`launchctl bootstrap 失败：${r.stderr.toString().trim()}`);
  return `已安装 ${PLIST}（程序副本 ${app}），日志 ${LOG_PATH}`;
}

export function uninstall(): string {
  const uid = process.getuid?.() ?? 501;
  Bun.spawnSync(["launchctl", "bootout", `gui/${uid}/${LABEL}`]);
  if (existsSync(PLIST)) unlinkSync(PLIST);
  return `已移除 ${LABEL}`;
}
