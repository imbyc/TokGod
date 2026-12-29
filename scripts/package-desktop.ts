import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { createMacUpdateArchive } from './mac-update-archive';
const version=JSON.parse(readFileSync('package.json','utf8')).version as string;
assert.match(version,/^0\.3\.\d+$/);
const dir=resolve(process.argv[2]??'artifacts');mkdirSync(dir,{recursive:true});
const release=resolve('desktop/src-tauri/target/release');
const target=process.platform==='darwin'&&process.arch==='arm64'?'darwin-aarch64':process.platform==='win32'&&process.arch==='x64'?'windows-x86_64':null;
assert.ok(target,'Distribution currently covers macOS arm64 and Windows x64');
function run(command:string,args:string[],cwd?:string){
 const result=Bun.spawnSync([command,...args],{cwd,stdout:'pipe',stderr:'pipe'});
 if(result.exitCode!==0)throw Error(`${command} failed: ${result.stderr.toString()}`);
}
const name=`TokGod_${version}_${target}`;
let installer:string,archive:string;
if(process.platform==='darwin'){
 const app=join(release,'bundle/macos/TokGod.app');
 assert.ok(existsSync(join(app,'Contents/MacOS/tokgod-verify')),'Build the native Mac app with bash macos/build.sh first');
 assert.equal(Bun.spawnSync(['plutil','-extract','CFBundleShortVersionString','raw',join(app,'Contents/Info.plist')]).stdout.toString().trim(),version,'Wrong Mac bundle version');
 // The compiled Bun sidecar must be signed after compilation. Signing only the
 // outer bundle leaves a modified embedded executable and fails deep verification.
 run('/usr/bin/codesign',['--force','--sign','-',join(app,'Contents/MacOS/tokgod-engine')]);
 run('/usr/bin/codesign',['--force','--sign','-',app]);
 run('/usr/bin/codesign',['--verify','--deep','--strict',app]);
 installer=name+'.zip';archive=name+'.app.tar.gz';
 run('/usr/bin/ditto',['-c','-k','--sequesterRsrc','--keepParent',app,join(dir,installer)]);
 createMacUpdateArchive(app,join(dir,archive));
}else{
 const folder=join(release,'bundle/nsis');
 const installers=readdirSync(folder).filter(n=>n.endsWith('.exe'));
 assert.equal(installers.length,1,'Exactly one NSIS installer is required');
 installer=name+'-setup.exe';archive=installer;cpSync(join(folder,installers[0]),join(dir,installer));
}
let signature:string|null=null;
if(process.env.TAURI_SIGNING_PRIVATE_KEY || process.env.TAURI_SIGNING_PRIVATE_KEY_PATH){
 run(process.execPath,['run','tauri','signer','sign','--app-version',version,join(dir,archive)],resolve('desktop'));
 signature=readFileSync(join(dir,archive+'.sig'),'utf8').trim();assert.ok(signature.length>20,'Missing updater signature');
}else console.log('No updater signing secret configured; unsigned test archives only, no automatic-update manifest');
for(const name of new Set([installer,archive]))assert.ok(existsSync(join(dir,name)));
const metadata={platform:target,version,installer,archive,signature};
writeFileSync(join(dir,`metadata-${target}.json`),JSON.stringify(metadata,null,2)+'\n');
const sums=[...new Set([installer,archive])].map(n=>`${createHash('sha256').update(readFileSync(join(dir,n))).digest('hex')}  ${n}`).join('\n');
writeFileSync(join(dir,`SHA256SUMS-${target}.txt`),sums+'\n');
console.log(`Packaged ${target} ${version}; updater signature: ${signature?'present':'not configured'}`);
