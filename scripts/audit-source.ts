import { readFileSync, lstatSync } from 'node:fs';
// Audit only Git's source inventory. Private build folders and local credentials
// must stay excluded. Findings report file/rule names, never matched secrets.
const listing=Bun.spawnSync(['git','ls-files','--cached','--others','--exclude-standard','-z']);
if(listing.exitCode!==0)throw Error('Unable to enumerate source files');
const files=[...new Set(listing.stdout.toString().split('\0').filter(Boolean))];
const forbidden=/(?:^|\/)(?:node_modules|target|dist|\.tokman|\.env(?:\..+)?|config\.json)(?:\/|$)|\.(?:kdbx|keyx|key|pem|p12|pfx|db|sqlite|log|ndjson|jsonl|exe|zip|sig)$/i;
const patterns:[string,RegExp][]=[
 ['GitHub PAT',/github_pat_[A-Za-z0-9_]{40,}|gh[pousr]_[A-Za-z0-9]{30,}/],
 ['private key',/-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----/],
 ['AWS credential',/\bAKIA[0-9A-Z]{16}\b/],
 ['personal machine path',/\/Users\/(?:luo)\b|\/Volumes\/(?:xcode|byc)\//],
 ['retired repository',/github\.com\/zaizuole\/tokman/i],
];
let failed=false;
for(const file of files){
 if(forbidden.test(file)){console.error(`${file}: forbidden source path`);failed=true;continue;}
 if(!lstatSync(file).isFile()){console.error(`${file}: source must be a regular file`);failed=true;continue;}
 const content=readFileSync(file);if(content.includes(0))continue;
 for(const [name,pattern] of patterns)if(pattern.test(content.toString())){console.error(`${file}: ${name}`);failed=true;}
}
if(failed)process.exit(1);
console.log(`Source inventory checked: ${files.length} files; no credentials, personal records or build output found`);
