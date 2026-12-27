import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("saving GitHub sync keeps unrelated local settings", () => {
  const dir = mkdtempSync(join(tmpdir(), "tokgod-settings-"));
  try {
    writeFileSync(
      join(dir, "config.json"),
      JSON.stringify({
        cursor: { enabled: true, allMineBefore: "2026-03-01" },
        github: { enabled: false, repo: "", branch: "main" },
        codexRoots: ["/tmp/codex"],
      }),
    );
    const result = Bun.spawnSync(
      ["bun", "src/desktop.ts", "settings-save", JSON.stringify({ enabled: false, repo: "owner/private-stats", branch: "main" })],
      {
        cwd: join(import.meta.dir, ".."),
        env: { ...process.env, TOKMAN_DIR: dir, TOKMAN_HOME_OVERRIDE: dir },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    expect(result.exitCode).toBe(0);
    const saved = JSON.parse(readFileSync(join(dir, "config.json"), "utf8"));
    expect(saved.github).toEqual({
      enabled: false,
      repo: "owner/private-stats",
      branch: "main",
    });
    expect(saved.cursor.enabled).toBe(true);
    expect(saved.codexRoots).toEqual(["/tmp/codex"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("enabling GitHub sync without a repository is rejected", () => {
  const dir = mkdtempSync(join(tmpdir(), "tokgod-settings-"));
  try {
    const result = Bun.spawnSync(
      ["bun", "src/desktop.ts", "settings-save", JSON.stringify({ enabled: true, repo: "" })],
      {
        cwd: join(import.meta.dir, ".."),
        env: { ...process.env, TOKMAN_DIR: dir, TOKMAN_HOME_OVERRIDE: dir },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    expect(result.exitCode).toBe(0);
    const body = JSON.parse(result.stdout.toString());
    expect(body.error).toContain("仓库");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("saving an invalid GitHub token does not keep the credential", () => {
  const dir = mkdtempSync(join(tmpdir(), "tokgod-settings-"));
  try {
    const result = Bun.spawnSync([process.execPath, "src/desktop.ts", "github-auth-save"], {
      cwd: join(import.meta.dir, ".."),
      env: {
        ...process.env,
        TOKMAN_DIR: dir,
        TOKMAN_HOME_OVERRIDE: dir,
        TOKMAN_GITHUB_TOKEN_INPUT: "not-a-real-token",
        GITHUB_TOKEN: "",
        PATH: "/usr/bin:/bin",
        HOME: dir,
      },
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(result.exitCode).toBe(0);
    const body = JSON.parse(result.stdout.toString());
    expect(body.error).toBeTruthy();
    expect(JSON.stringify(body)).not.toContain("not-a-real-token");
    expect(() => statSync(join(dir, "github-token"))).toThrow();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
