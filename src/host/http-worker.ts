// The parent validates the target and supplies only the approved request.
import { workerData } from 'node:worker_threads';
const {memory,url,method,headers,body,timeout,retries}=workerData;
const flag=new Int32Array(memory,0,1);
async function request(){
  for(let i=0;i<=retries;i++){
    try{
      const response=await fetch(url,{method,headers,body,redirect:'error',signal:AbortSignal.timeout(timeout)});
      if(response.status>=500 && i<retries){await response.body?.cancel();continue;}
      const reader=response.body?.getReader();
      const chunks:Uint8Array[]=[];
      let size=0;
      while(reader){
        const next=await reader.read();
        if(next.done)break;
        size+=next.value.byteLength;
        if(size>1024*1024){await reader.cancel();return {error:'HTTP response exceeds 1 MiB.'};}
        chunks.push(next.value);
      }
      return {status:response.status,ok:response.ok,body:Buffer.concat(chunks).toString('utf8'),headers:Object.fromEntries(response.headers)};
    }catch{if(i===retries)return {error:'HTTP request failed, timed out, or redirected.'};}
  }
  return {error:'Invalid request.'};
}
void request().then(result=>{
  const bytes=Buffer.from(JSON.stringify(result));
  const target=new Uint8Array(memory,4);
  if(bytes.length<=target.length)target.set(bytes);
  Atomics.store(flag,0,bytes.length<=target.length?bytes.length:-1);
  Atomics.notify(flag,0);
});

