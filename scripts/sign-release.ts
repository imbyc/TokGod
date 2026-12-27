import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { prepareRelease } from './prepare-release';

// Sign the final Mac archive and Windows installer locally when the build
// environment has no signing key. Keys remain in the maintainer's password vault.
const directory=resolve(process.argv[2]??'artifacts');
const version=JSON.parse(readFileSync('package.json','utf8')).version as string;
const tag=process.argv[3];
assert.equal(tag,`v${version}`,'Tag must match the source version');
assert.ok(process.env.TAURI_SIGNING_PRIVATE_KEY || process.env.TAURI_SIGNING_PRIVATE_KEY_PATH,'Provide the existing updater signing key through the environment');
// Validate both platform artifacts and their versions before signing anything.
prepareRelease(directory,tag,version);
for(const platform of ['darwin-aarch64','windows-x86_64']){
  const path=join(directory,`metadata-${platform}.json`);
  const metadata=JSON.parse(readFileSync(path,'utf8'));
  const archive=join(directory,metadata.archive);
  const result=Bun.spawnSync([process.execPath,'run','tauri','signer','sign','--app-version',version,archive],{
    cwd:resolve('desktop'),
    env:{...process.env,TAURI_SIGNING_PRIVATE_KEY_PASSWORD:process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD??''},
    stdout:'pipe',stderr:'pipe',
  });
  assert.equal(result.exitCode,0,`Could not sign ${platform}; check the key and password without logging them`);
  metadata.signature=readFileSync(archive+'.sig','utf8').trim();
  assert.ok(metadata.signature.length>20,'Missing updater signature');
  writeFileSync(path,JSON.stringify(metadata,null,2)+'\n');
}
const prepared=Bun.spawnSync([process.execPath,'scripts/prepare-release.ts',directory,tag],{stdout:'inherit',stderr:'inherit'});
assert.equal(prepared.exitCode,0,'Could not prepare the signed release');
console.log(`Signed both platform updates for ${tag}; no key was uploaded`);
