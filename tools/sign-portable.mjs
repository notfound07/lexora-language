import {createHash,createPrivateKey,createPublicKey,sign} from 'node:crypto';
import {copyFileSync,mkdirSync,readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {files,validate} from './portable.mjs';
const {version}=JSON.parse(readFileSync('package.json'));
const key=createPrivateKey(process.env.LEXORA_UPDATE_KEY);
delete process.env.LEXORA_UPDATE_KEY;
const pub=createPublicKey(key).export({type:'spki',format:'pem'});
const out=resolve('releases/v'+version+'-preview');
const feed=out+'/site/updates';
const root=mkdtempSync(tmpdir()+'/portable-');
try{
  mkdirSync(feed,{recursive:true});
  mkdirSync(root+'/'+version);
  const hashes={};
  for(const file of files){
    const bytes=readFileSync('desktop/build/host/'+file);
    hashes[file]=createHash('sha256').update(bytes).digest('hex');
    writeFileSync(feed+'/'+file,bytes);
    writeFileSync(root+'/'+version+'/'+file,bytes);
  }
  const body=JSON.stringify({product:'lexora-portable-preview',version,hashes});
  const envelope={body,signature:sign(null,Buffer.from(body),key).toString('base64')};
  validate(envelope,pub);
  writeFileSync(feed+'/update.json',JSON.stringify(envelope));
  copyFileSync(feed+'/update.json',root+'/'+version+'/update.json');
  writeFileSync(root+'/publisher.pem',pub);
  writeFileSync(root+'/current',version);
  copyFileSync('tools/portable.mjs',root+'/portable.mjs');
  execFileSync('zip',['-qr',out+'/Lexora-auto-'+version+'.zip','.'],{cwd:root});
}finally{rmSync(root,{recursive:true,force:true});}
