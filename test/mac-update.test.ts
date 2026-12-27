import { expect, test } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMacUpdateArchive, validateMacUpdateArchive } from '../scripts/mac-update-archive';

const macTest=process.platform==='darwin'?test:test.skip;
macTest('Mac update packaging excludes resource metadata that the updater cannot extract',()=>{
 const root=mkdtempSync(join(tmpdir(),'tokgod-mac-update-'));
 try{
  const app=join(root,'TokGod.app');
  mkdirSync(join(app,'Contents'),{recursive:true});
  writeFileSync(join(app,'Contents/Info.plist'),'fixture app');
  const attr=Bun.spawnSync(['/usr/bin/xattr','-w','com.apple.TokGodArchiveTest','resource metadata',app]);
  expect(attr.exitCode).toBe(0);
  const archive=join(root,'update.tar.gz');
  createMacUpdateArchive(app,archive);
  expect(validateMacUpdateArchive(archive,'TokGod.app')).toEqual(['TokGod.app','TokGod.app/Contents','TokGod.app/Contents/Info.plist']);
 }finally{rmSync(root,{recursive:true,force:true})}
});
macTest('raw archive inspection rejects the top-level AppleDouble file hidden by macOS tar listings',()=>{
 const root=mkdtempSync(join(tmpdir(),'tokgod-mac-update-'));
 try{
  mkdirSync(join(root,'TokGod.app/Contents'),{recursive:true});
  writeFileSync(join(root,'TokGod.app/Contents/Info.plist'),'fixture app');
  writeFileSync(join(root,'._TokGod.app'),'resource metadata');
  const archive=join(root,'broken.tar.gz');
  const result=Bun.spawnSync(['/usr/bin/tar','--format=ustar','-czf',archive,'-C',root,'._TokGod.app','TokGod.app'],{env:{...process.env,COPYFILE_DISABLE:'1'}});
  expect(result.exitCode).toBe(0);
  expect(()=>validateMacUpdateArchive(archive,'TokGod.app')).toThrow('top-level app directory');
 }finally{rmSync(root,{recursive:true,force:true})}
});
