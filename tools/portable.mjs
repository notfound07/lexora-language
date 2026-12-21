// Optional portable distribution. Only the three fixed application files are updated.
import {createPublicKey,verify,createHash} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,dirname,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
export const files=['lexora.cjs','http-worker.cjs','Lexora.html'];
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const versionPattern=/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/;
function newer(a,b){
  const parts=b.split('.');
  for(const [i,value] of a.split('.').entries()){
    const diff=Number(value)-Number(parts[i]);
    if(diff)return diff>0;
  }
  return false;
}
export function validate(envelope,key){
  const pub=createPublicKey(key);
  if(pub.asymmetricKeyType!=='ed25519'||!verify(null,Buffer.from(envelope.body),pub,Buffer.from(envelope.signature,'base64')))
    throw Error('Invalid update signature.');
  const manifest=JSON.parse(envelope.body);
  if(manifest.product!=='lexora-portable-preview'||typeof manifest.version!=='string'||!versionPattern.test(manifest.version))
    throw Error('Unsupported update.');
  for(const name of files)if(!/^[a-f0-9]{64}$/.test(manifest.hashes[name]))throw Error('Missing digest.');
  return manifest;
}
function inspect(folder,key){
  const m=validate(JSON.parse(readFileSync(join(folder,'update.json'),'utf8')),key);
  for(const name of files)if(hash(readFileSync(join(folder,name)))!==m.hashes[name])throw Error('File mismatch: '+name);
  return m;
}
async function download(url,limit){
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(5000),cache:'no-store'});
  if(!response.ok)throw Error('HTTP '+response.status);
  const chunks=[];
  let size=0;
  for await(const chunk of response.body){
    size+=chunk.length;
    if(size>limit)throw Error('Update exceeds size limit.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
export async function update(root,key,get=download){
  const pointer=join(root,'current');
  const version=readFileSync(pointer,'utf8').trim();
  if(!versionPattern.test(version))throw Error('Invalid installed version.');
  const prior=join(root,version);
  if(inspect(prior,key).version!==version)throw Error('Installed version mismatch.');
  const base='https://notfound07.github.io/lexora-language/updates/';
  let stage;
  try{
    const envelope=await get(base+'update.json',8192);
    const m=validate(JSON.parse(envelope.toString()),key);
    if(!newer(m.version,version))return prior;
    stage=mkdtempSync(join(root,'.incoming-'));
    writeFileSync(join(stage,'update.json'),envelope);
    for(const name of files){
      const bytes=await get(base+name,8*1024*1024);
      writeFileSync(join(stage,name),bytes);
    }
    inspect(stage,key);
    const dest=join(root,m.version);
    if(!existsSync(dest))renameSync(stage,dest);
    if(inspect(dest,key).version!==m.version)throw Error('Staged version mismatch.');
    const tmp=join(root,'.current-'+process.pid);
    writeFileSync(tmp,m.version,{flag:'wx'});
    renameSync(tmp,pointer);
    return dest;
  }catch(err){
    console.error('Update skipped. Using verified '+version+'. '+err.message);
    return prior;
  }finally{
    if(stage)rmSync(stage,{recursive:true,force:true});
  }
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const root=dirname(fileURLToPath(import.meta.url));
  const folder=await update(root,readFileSync(join(root,'publisher.pem')));
  const child=spawnSync(process.execPath,[join(folder,'lexora.cjs'),...process.argv.slice(2)],{stdio:'inherit'});
  process.exitCode=child.status??1;
}
