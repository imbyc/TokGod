import {expect,test} from 'bun:test';
import {mkdtempSync,writeFileSync,rmSync,existsSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {prepareRelease} from '../scripts/prepare-release';
import {prepareDownloads} from '../scripts/downloads';
function fixture(signed:boolean,version='0.3.1'){
 const dir=mkdtempSync(join(tmpdir(),'tokgod-release-'));
 for(const platform of ['darwin-aarch64','windows-x86_64']){
  const archive=`TokGod_${version}_${platform}${platform.startsWith('darwin')?'.app.tar.gz':'-setup.exe'}`;
  const installer=platform.startsWith('darwin')?`TokGod_${version}_${platform}.zip`:archive;
  writeFileSync(join(dir,archive),'test build archive');
  if(installer!==archive)writeFileSync(join(dir,installer),'test Mac installer '+version);
  const signature=signed?'fixture-signature-'+platform:null;
  if(signature)writeFileSync(join(dir,archive+'.sig'),signature);
  writeFileSync(join(dir,'metadata-'+platform+'.json'),JSON.stringify({platform,version,archive,installer,signature}));
 }
 return dir;
}
test('unsigned release has manual installers and checksums, no misleading updater feed',()=>{
 const dir=fixture(false);try{const result=prepareRelease(dir,'v0.3.1','0.3.1');expect(result.signed).toBe(false);expect(existsSync(join(dir,'latest.json'))).toBe(false);expect(result.assets).toContain('TokGod-macOS-arm64.zip');expect(result.assets).toContain('TokGod-Windows-x64-setup.exe');expect(readFileSync(join(dir,'DOWNLOADS_SHA256SUMS.txt'),'utf8')).toContain('TokGod-macOS-arm64.zip');expect(()=>prepareRelease(dir,'v0.3.2','0.3.1')).toThrow('Tag');}finally{rmSync(dir,{recursive:true,force:true})}
});
test('public release refuses unsigned or partially signed updates before generating publication files',()=>{
 for(const partiallySigned of [false,true]){
  const dir=fixture(false);try{
   if(partiallySigned){
    const file=join(dir,'metadata-darwin-aarch64.json');
    const meta=JSON.parse(readFileSync(file,'utf8'));
    meta.signature='fixture-mac-signature';
    writeFileSync(file,JSON.stringify(meta));
    writeFileSync(join(dir,meta.archive+'.sig'),meta.signature);
   }
   expect(()=>prepareRelease(dir,'v0.3.1','0.3.1','imbyc/TokGod',true)).toThrow('Publishing requires signed');
   expect(existsSync(join(dir,'latest.json'))).toBe(false);
   expect(existsSync(join(dir,'release-assets.json'))).toBe(false);
  }finally{rmSync(dir,{recursive:true,force:true})}
 }
});
test('publisher rejects an unsigned asset list before making any GitHub request',()=>{
 const dir=fixture(false);try{
  prepareRelease(dir,'v0.3.1','0.3.1');
  const result=Bun.spawnSync([process.execPath,'scripts/publish-release.ts','v0.3.1',dir],{
   cwd:join(import.meta.dir,'..'),
   env:{...process.env,GITHUB_REPOSITORY:'imbyc/TokGod',GITHUB_REF_TYPE:'tag',GITHUB_REF_NAME:'v0.3.1'},
   stdout:'pipe',stderr:'pipe',
  });
  expect(result.exitCode).not.toBe(0);
  expect(result.stderr.toString()).toContain('A public release must include the signed automatic-update manifest');
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('stable download names survive a version change and preserve installer bytes',()=>{
 let names:string[]|undefined;
 for(const version of ['0.3.1','0.3.2']){
  const dir=fixture(false,version);try{
   const result=prepareDownloads(dir,version);
   if(names)expect(result).toEqual(names);else names=result;
   expect(readFileSync(join(dir,'TokGod-macOS-arm64.zip'))).toEqual(readFileSync(join(dir,`TokGod_${version}_darwin-aarch64.zip`)));
   expect(readFileSync(join(dir,'TokGod-Windows-x64-setup.exe'))).toEqual(readFileSync(join(dir,`TokGod_${version}_windows-x86_64-setup.exe`)));
   rmSync(join(dir,`TokGod_${version}_windows-x86_64-setup.exe`));
   expect(()=>prepareDownloads(dir,version)).toThrow('Missing');
  }finally{rmSync(dir,{recursive:true,force:true})}
 }
});
test('signed release requires both platforms and matching per-archive signature files',()=>{
 const dir=fixture(true);try{expect(prepareRelease(dir,'v0.3.1','0.3.1').signed).toBe(true);const feed=JSON.parse(readFileSync(join(dir,'latest.json'),'utf8'));expect(Object.keys(feed.platforms).sort()).toEqual(['darwin-aarch64','windows-x86_64']);expect(feed.platforms['windows-x86_64'].url).toStartWith('https://github.com/imbyc/TokGod/releases/download/v0.3.1/');writeFileSync(join(dir,'TokGod_0.3.1_windows-x86_64-setup.exe.sig'),'different');expect(()=>prepareRelease(dir,'v0.3.1','0.3.1')).toThrow('signature');rmSync(join(dir,'metadata-windows-x86_64.json'));expect(()=>prepareRelease(dir,'v0.3.1','0.3.1')).toThrow('Both supported platforms');}finally{rmSync(dir,{recursive:true,force:true})}
});
