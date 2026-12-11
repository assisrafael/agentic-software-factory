const fs=require('fs');const c={};const o=fs.readFileSync;
fs.readFileSync=function(p,...a){const k=String(p);c[k]=(c[k]||0)+1;return o.call(this,p,...a)};
process.on('exit',()=>{fs.writeSync(2,`maxRSS_MB=${Math.round(process.resourceUsage().maxRSS/1024)} reads=${Object.values(c).reduce((a,b)=>a+b,0)} filesRead=${Object.keys(c).length} maxPerFile=${Math.max(0,...Object.values(c))}\n`);
 for(const [k,v] of Object.entries(c)) if(v>1) fs.writeSync(2,`  ${v}x ${k}\n`)});
