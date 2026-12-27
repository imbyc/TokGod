import { readFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

// Inspect raw ustar headers: macOS tar's own listing hides AppleDouble files,
// while the updater's Rust tar reader sees them and strips their first component.
export function validateMacUpdateArchive(archive:string,bundleName:string):string[]{
 const data=gunzipSync(readFileSync(archive));
 const entries:string[]=[];
 for(let offset=0;offset+512<=data.length;){
  const header=data.subarray(offset,offset+512);
  if(header.every(byte=>byte===0))break;
  const field=(start:number,length:number)=>header.subarray(start,start+length).toString().split('\0')[0];
  const name=[field(345,155),field(0,100)].filter(Boolean).join('/').replace(/\/$/,'');
  const type=header[156];
  const size=Number.parseInt(field(124,12).trim()||'0',8);
  assert.ok(Number.isSafeInteger(size)&&size>=0,'Invalid ustar entry size');
  if(!entries.length)assert.ok(name===bundleName&&type===53,'Updater archive must start with its top-level app directory');
  assert.ok(name===bundleName||name.startsWith(bundleName+'/'),'Unexpected updater archive root');
  assert.ok(!name.split('/').some(part=>part.startsWith('._')||part==='..'),'Updater archive must not contain AppleDouble metadata');
  assert.ok(type===0||type===48||type===53,'Updater archive must contain only regular files and directories');
  entries.push(name);
  offset+=512+Math.ceil(size/512)*512;
  assert.ok(offset<=data.length,'Truncated updater archive');
 }
 assert.ok(entries.includes(bundleName+'/Contents/Info.plist'),'Missing app bundle metadata');
 return entries;
}

export function createMacUpdateArchive(app:string,archive:string){
 const result=Bun.spawnSync(['/usr/bin/tar','--format=ustar','--no-mac-metadata','--no-xattrs','-czf',archive,'-C',dirname(app),basename(app)],{
  env:{...process.env,COPYFILE_DISABLE:'1'},stdout:'pipe',stderr:'pipe',
 });
 assert.equal(result.exitCode,0,`Could not create Mac updater archive: ${result.stderr.toString()}`);
 validateMacUpdateArchive(archive,basename(app));
}
