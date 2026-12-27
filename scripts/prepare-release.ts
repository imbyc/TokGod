import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { prepareDownloads } from './downloads';
interface Metadata { platform:string;version:string;installer:string;archive:string;signature:string|null }
export function prepareRelease(directory:string,tag:string,version:string,repository='imbyc/TokGod',requireSigned=false) {
  assert.equal(tag,`v${version}`,'Tag must match the source version');
  assert.match(version,/^0\.3\.\d+$/);
  assert.equal(repository,'imbyc/TokGod','Release target must be the personal repository');
  const files=readdirSync(directory).filter(n=>/^metadata-.+\.json$/.test(n));
  const metadata=files.map(n=>JSON.parse(readFileSync(join(directory,n),'utf8')) as Metadata);
  assert.deepEqual(metadata.map(m=>m.platform).sort(),['darwin-aarch64','windows-x86_64'],'Both supported platforms must be built before publishing');
  const names=new Set<string>();
  for(const meta of metadata){
    assert.equal(meta.version,version,'Artifact version differs from the release');
    for(const name of [meta.installer,meta.archive]){
      assert.equal(basename(name),name,'Artifact path is not a filename');
      assert.match(name,new RegExp(`^TokGod_${version.replaceAll('.','\\.')}_${meta.platform}[A-Za-z0-9_.-]*$`));
      assert.ok(existsSync(join(directory,name)),`Missing ${name}`);
      names.add(name);
    }
    if(meta.signature){
      assert.equal(readFileSync(join(directory,meta.archive+'.sig'),'utf8').trim(),meta.signature,'Updater signature differs from metadata');
      names.add(meta.archive+'.sig');
    }
  }
  const signed=metadata.every(m=>Boolean(m.signature));
  assert.ok(!requireSigned || signed,'Publishing requires signed updater archives for both platforms; sign the build artifacts before releasing');
  for(const name of prepareDownloads(directory,version))names.add(name);
  if(signed){
    const platforms=Object.fromEntries(metadata.map(m=>[m.platform,{signature:m.signature,url:`https://github.com/${repository}/releases/download/${tag}/${m.archive}`}]))
    writeFileSync(join(directory,'latest.json'),JSON.stringify({version,pub_date:new Date().toISOString(),notes:`TokGod ${version}`,platforms},null,2)+'\n');
    names.add('latest.json');
  }else assert.ok(!existsSync(join(directory,'latest.json')),'An unsigned release must not advertise an automatic update');
  const checksums=[...names].sort().map(name=>`${createHash('sha256').update(readFileSync(join(directory,name))).digest('hex')}  ${name}`).join('\n');
  writeFileSync(join(directory,'SHA256SUMS.txt'),checksums+'\n');names.add('SHA256SUMS.txt');
  writeFileSync(join(directory,'release-assets.json'),JSON.stringify([...names].sort(),null,2)+'\n');
  return {signed,assets:[...names].sort()};
}
if(import.meta.main){
  const dir=resolve(process.argv[2]??'artifacts'),tag=process.argv[3];
  const version=JSON.parse(readFileSync('package.json','utf8')).version as string;
  const result=prepareRelease(dir,tag,version,'imbyc/TokGod',true);
  const changelog=readFileSync('CHANGELOG.md','utf8');
  const section=changelog.split(`## ${version}\n`)[1]?.split('\n## ')[0]?.trim();assert.ok(section,'Release notes are missing');
  const status=result.signed?'安装包与自动更新包已生成更新签名。':'此版本未配置更新签名密钥，只提供手动安装包，不提供自动更新清单。';
  writeFileSync(join(dir,'release-notes.md'),`${section}\n\n${status}\n\n当前构建未使用 Apple Developer ID 公证或 Windows Authenticode 证书。macOS 支持 Apple Silicon，Windows 支持 x64。校验值见 SHA256SUMS.txt。\n`);
  console.log(`Prepared ${tag}: ${result.assets.length} assets; signed updater feed: ${result.signed}`);
}
