import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const repository = 'imbyc/TokGod';
export const downloads = [
  { suffix: 'darwin-aarch64.zip', name: 'TokGod-macOS-arm64.zip' },
  { suffix: 'windows-x86_64-setup.exe', name: 'TokGod-Windows-x64-setup.exe' },
] as const;
const checksumName = 'DOWNLOADS_SHA256SUMS.txt';
const hash = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

/** Stable download names are byte-for-byte copies; updater URLs stay versioned. */
export function prepareDownloads(directory: string, version: string): string[] {
  assert.match(version, /^0\.3\.\d+$/);
  const sources = downloads.map(item => ({ ...item, source: `TokGod_${version}_${item.suffix}` }));
  for (const item of sources) assert.ok(existsSync(join(directory, item.source)), `Missing ${item.source}`);
  for (const item of sources) copyFileSync(join(directory, item.source), join(directory, item.name));
  writeFileSync(join(directory, checksumName), sources.map(item => `${hash(join(directory, item.name))}  ${item.name}`).join('\n') + '\n');
  return [...sources.map(item => item.name), checksumName];
}

// Add stable links to an already published release without rebuilding or
// replacing its original installers, checksums, tag or updater feed.
if (import.meta.main) {
  assert.equal(process.env.GITHUB_REPOSITORY, repository);
  assert.equal(process.env.GITHUB_EVENT_NAME, 'workflow_dispatch');
  const tag = process.argv[2];
  assert.match(tag, /^v0\.3\.\d+$/);
  const version = tag.slice(1);
  const directory = resolve('artifacts/downloads');
  mkdirSync(directory, { recursive: true });
  function gh(args: string[]) {
    const result = Bun.spawnSync(['gh', ...args], { stdout: 'pipe', stderr: 'pipe' });
    assert.equal(result.exitCode, 0, result.stderr.toString());
    return result.stdout.toString();
  }
  const release = JSON.parse(gh(['release', 'view', tag, '--repo', repository, '--json', 'tagName,isDraft,isPrerelease,assets']));
  assert.equal(release.tagName, tag);
  assert.equal(release.isDraft, false, 'Only published releases can receive stable downloads');
  assert.equal(release.isPrerelease, false, 'Latest downloads require a regular release');
  const originals = downloads.map(item => `TokGod_${version}_${item.suffix}`);
  gh(['release', 'download', tag, '--repo', repository, '--dir', directory, ...[...originals, 'SHA256SUMS.txt'].flatMap(name => ['--pattern', name])]);
  const sums = new Map(readFileSync(join(directory, 'SHA256SUMS.txt'), 'utf8').trim().split('\n').map(line => {
    const match = /^([a-f0-9]{64})  (.+)$/.exec(line);
    assert.ok(match, 'Invalid published checksum file');
    return [match[2], match[1]] as const;
  }));
  for (const name of originals) assert.equal(hash(join(directory, name)), sums.get(name), `Published checksum mismatch: ${name}`);
  const aliases = prepareDownloads(directory, version);
  const existing = aliases.filter(name => release.assets.some((asset: { name: string }) => asset.name === name));
  if (existing.length) {
    const destination = join(directory, 'existing');
    mkdirSync(destination, { recursive: true });
    gh(['release', 'download', tag, '--repo', repository, '--dir', destination, ...existing.flatMap(name => ['--pattern', name])]);
    for (const name of existing) assert.equal(hash(join(directory, name)), hash(join(destination, name)), `Existing download differs: ${name}`);
  }
  const missing = aliases.filter(name => !existing.includes(name));
  if (missing.length) gh(['release', 'upload', tag, '--repo', repository, ...missing.map(name => join(directory, name))]);
  console.log(`Verified stable downloads for ${tag}: ${aliases.join(', ')}`);
}
