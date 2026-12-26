import { join } from "node:path";
const target = Bun.spawnSync(["rustc", "-vV"])
  .stdout.toString()
  .match(/^host: (.+)$/m)?.[1];
if (
  !target ||
  !/^(aarch64|x86_64)-(apple-darwin|pc-windows-msvc)$/.test(target)
)
  throw Error("Build on the target Mac or Windows machine");
const output = join(
  "src-tauri",
  "binaries",
  `tokgod-engine-${target}${process.platform === "win32" ? ".exe" : ""}`,
);
const result = Bun.spawnSync(
  [
    process.execPath,
    "build",
    "--compile",
    "../src/desktop.ts",
    "--outfile",
    output,
  ],
  { stdout: "inherit", stderr: "inherit" },
);
process.exit(result.exitCode);
