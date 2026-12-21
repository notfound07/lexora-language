import {readFileSync,readdirSync,statSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {assets} from './assets.mjs';
const {version}=JSON.parse(readFileSync('package.json'));
const dir=process.argv[2];
const names=readdirSync(dir).filter(name=>name!=='SHA256SUMS.txt').sort();
for(const [,file] of assets(version)){
  if(file!=='SHA256SUMS.txt'&&!names.includes(file))throw Error('Missing release asset '+file);
}
const rows=names.map(file=>{
  const path=dir+'/'+file;
  if(!/^[a-zA-Z0-9._-]+$/.test(file)||!statSync(path).isFile()||!statSync(path).size)throw Error('Unexpected asset '+file);
  return createHash('sha256').update(readFileSync(path)).digest('hex')+'  '+file;
});
writeFileSync(dir+'/SHA256SUMS.txt',rows.join('\n')+'\n');
