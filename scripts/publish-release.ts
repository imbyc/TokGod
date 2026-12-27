import { readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import assert from 'node:assert/strict';
const tag=process.argv[2],dir=resolve(process.argv[3]??'artifacts');
assert.equal(process.env.GITHUB_REPOSITORY,'imbyc/TokGod','Only the personal repository is allowed');
assert.equal(process.env.GITHUB_REF_TYPE,'tag','Publishing requires an actual tag event');
assert.equal(process.env.GITHUB_REF_NAME,tag);
const files=JSON.parse(readFileSync(join(dir,'release-assets.json'),'utf8')) as string[];
for(const file of files)assert.equal(basename(file),file);
assert.ok(files.includes('latest.json'),'A public release must include the signed automatic-update manifest');
const feed=JSON.parse(readFileSync(join(dir,'latest.json'),'utf8'));
assert.equal(`v${feed.version}`,tag,'The update manifest must match the release tag');
assert.deepEqual(Object.keys(feed.platforms).sort(),['darwin-aarch64','windows-x86_64']);
for(const platform of Object.values(feed.platforms) as {url:string;signature:string}[]){
  const archive=basename(new URL(platform.url).pathname);
  assert.equal(platform.url,`https://github.com/imbyc/TokGod/releases/download/${tag}/${archive}`);
  assert.ok(files.includes(archive) && files.includes(archive+'.sig'),'Signed update archive is missing from the release');
  assert.equal(readFileSync(join(dir,archive+'.sig'),'utf8').trim(),platform.signature,'Update manifest signature differs from the artifact');
}
function run(args:string[]){const result=Bun.spawnSync(['gh',...args],{stdout:'inherit',stderr:'inherit'});assert.equal(result.exitCode,0,'GitHub release operation failed')}
// Make incomplete uploads a draft; only publish after every platform was verified.
run(['release','create',tag,'--repo','imbyc/TokGod','--verify-tag','--draft','--title',`TokGod ${tag}`,'--notes-file',join(dir,'release-notes.md'),...files.map(f=>join(dir,f))]);
run(['release','edit',tag,'--repo','imbyc/TokGod','--draft=false','--latest']);
