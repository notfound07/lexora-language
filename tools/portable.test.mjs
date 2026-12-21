import {generateKeyPairSync,createHash,sign} from 'node:crypto';
import {mkdirSync,mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {files,validate,update} from './portable.mjs';
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const pub=publicKey.export({type:'spki',format:'pem'});
const root=mkdtempSync(join(tmpdir(),'portable-'));
function envelope(version){
  const hashes=Object.fromEntries(files.map(f=>[f,createHash('sha256').update(f).digest('hex')]));
  const body=JSON.stringify({product:'lexora-portable-preview',version,hashes});
  return {body,signature:sign(null,Buffer.from(body),privateKey).toString('base64')};
}
const feed=(version,broken=false)=>async url=>Buffer.from(url.endsWith('update.json')?
  JSON.stringify(envelope(version)):broken?'corrupt':url.split('/').at(-1));
try{
  mkdirSync(join(root,'0.9.2'));
  writeFileSync(join(root,'current'),'0.9.2');
  writeFileSync(join(root,'0.9.2','update.json'),JSON.stringify(envelope('0.9.2')));
  for(const f of files)writeFileSync(join(root,'0.9.2',f),f);
  assert.throws(()=>validate({...envelope('0.9.3'),body:'{}'},pub),/signature/);
  assert.equal(await update(root,pub,feed('0.9.3',true)),join(root,'0.9.2'));
  assert.equal(await update(root,pub,feed('0.9.3')),join(root,'0.9.3'));
  assert.equal(await update(root,pub,feed('0.9.1')),join(root,'0.9.3'));
  assert.equal(readFileSync(join(root,'current'),'utf8'),'0.9.3');
  console.log('Portable update, signature, fallback and rollback tests passed.');
}finally{rmSync(root,{recursive:true,force:true});}
