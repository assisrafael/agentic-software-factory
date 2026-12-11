// builds a synthetic factory: copy of control + big events history
import fs from 'node:fs'; import zlib from 'node:zlib'; import path from 'node:path';
const [src,dst]=process.argv.slice(2);
fs.cpSync(src,dst,{recursive:true});
const st=path.join(dst,'.dispatcher');
const now=Date.now(); const lines=[];
const mk=(n,t0)=>{const o=[];for(let i=0;i<n;i++){const t=t0+i*5000;const k=i%50;
 o.push(JSON.stringify(k==0?{t,at:'a',type:'builder_finished',task:'T00029-view-json-read-each-file-once-and-skip-old-events',usage:{in:1000,out:200,cost_usd:0.5}}:{t,at:'a',type:k%2?'cmd':'pass',cmd:'git fetch --prune origin '.repeat(3),ms:123,task:'x'}));}return o.join('\n')+'\n'};
fs.writeFileSync(path.join(st,'events.jsonl'),mk(100000,now-8*86400e3));
fs.writeFileSync(path.join(st,'events-2026-12-08.jsonl.gz'),zlib.gzipSync(mk(30000,now-30*86400e3)));
