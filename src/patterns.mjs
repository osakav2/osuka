export function inspectChart(text){
 if(typeof text!=='string'||text.length>4*1024*1024)return null;
 const sections=Object.create(null),allowed=new Set(['General','Difficulty','Metadata','HitObjects']);let section='';
 for(const line of text.split(/\r?\n/)){
  const s=line.trim();if(s.startsWith('[')&&s.endsWith(']')){section=s.slice(1,-1);if(!allowed.has(section))section='';else sections[section]??=[];}
  else if(s&&!s.startsWith('//')&&section){if(sections[section].length>=150000)return null;sections[section].push(s)}
 }
 const fields=n=>Object.fromEntries((sections[n]||[]).filter(s=>s.includes(':')).map(s=>{let i=s.indexOf(':');return[s.slice(0,i).trim(),s.slice(i+1).trim()]}));
 const general=fields('General'),dif=fields('Difficulty'),meta=fields('Metadata'),id=Number(meta.BeatmapID),mode=general.Mode==='3'?'mania':general.Mode==='0'||!general.Mode?'osu':null;if(!mode||!Number.isSafeInteger(id)||id<=0)return null;
 const n=mode==='mania'?Math.max(1,Math.min(18,Math.round(Number(dif.CircleSize)||4))):null;
 const hits=(sections.HitObjects||[]).map(x=>{const a=x.split(',');return{x:Number(a[0]),y:Number(a[1]),t:Number(a[2]),type:Number(a[3]),end:Number(a[5]?.split(':')[0])}}).filter(x=>Number.isFinite(x.t)&&x.t>=0&&x.t<=86400000&&Number.isFinite(x.x)&&x.x>=0&&x.x<=512&&Number.isFinite(x.y)&&x.y>=0&&x.y<=384&&Number.isSafeInteger(x.type)&&x.type>=0&&x.type<=255).sort((a,b)=>a.t-b.t);
 if(hits.length<10)return null;const span=Math.max(1,(hits.at(-1).t-hits[0].t)/1000);
 const total=hits.length;let fast=0,jump=0,stream=0,slider=0,hold=0,jack=0,chord=0,changes=0;let lastLane=new Map(),run=0;let buckets=new Map();
 for(let i=0;i<total;i++){const h=hits[i],p=hits[i-1];if(mode==='mania'){const lane=Math.min(n-1,Math.floor(h.x*n/512));const before=lastLane.get(lane);if(before!==undefined&&h.t-before>0&&h.t-before<=180)jack++;lastLane.set(lane,h.t);if(h.type&128)hold++;const k=Math.round(h.t/12);buckets.set(k,(buckets.get(k)||0)+1);if(p&&h.t-p.t>0&&h.t-p.t<=170)fast++;}else{if(h.type&2)slider++;if(!p)continue;const dt=h.t-p.t,dist=Math.hypot(h.x-p.x,h.y-p.y);if(dt>0&&dt<=220&&dist>=135)jump++;if(dt>0&&dt<=150&&dist<=190&&!(h.type&8)){run++;if(run>=3)stream++;}else run=0;if(dt>0&&dt<=160)fast++;if(i>1){let a=hits[i-2];if(Math.abs((h.t-p.t)-(p.t-a.t))>45)changes++;}}}
 if(mode==='mania')chord=[...buckets.values()].filter(x=>x>=2).reduce((a,b)=>a+b,0);
 return{mapId:id,mode,keys:n,title:(meta.Title||'').slice(0,512),version:(meta.Version||'').slice(0,512),count:total,seconds:span,density:total/span,patterns:mode==='mania'?{jack:jack/total,chord:chord/total,ln:hold/total,fast:fast/total}:{jump:jump/total,stream:stream/total,slider:slider/total,rhythm:changes/total,fast:fast/total}};
}
