// Calibrate from comparable observed scores, not the goal or an arbitrary star range.
const median=a=>{if(!a.length)return null;let x=[...a].sort((a,b)=>a-b),i=(x.length-1)/2;return(x[Math.floor(i)]+x[Math.ceil(i)])/2};
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
function distinct(plays,latest=true){
 let m=new Map();for(let p of plays){const key=p.mapId||p.title;if(!key)continue;const prev=m.get(key);if(!prev||(latest?Date.parse(p.date)>Date.parse(prev.date):Number(p.accuracy)>Number(prev.accuracy)))m.set(key,p)}return [...m.values()]
}
function bins(plays,quality){
 let grouped=new Map();for(let p of plays){let b=Math.floor(p.stars*2)/2;if(!grouped.has(b))grouped.set(b,[]);grouped.get(b).push(p)}
 return [...grouped].map(([min,p])=>({min,max:min+.5,n:p.length,pass:p.filter(x=>x.passed).length/p.length,quality:p.filter(x=>x.passed&&x.accuracy>=quality).length/p.length,median:median(p.map(x=>x.accuracy)),topQuality:Math.max(0,...p.filter(x=>x.passed&&x.accuracy>=quality).map(x=>x.stars)),topPass:Math.max(0,...p.filter(x=>x.passed).map(x=>x.stars))})).sort((a,b)=>a.min-b.min);
}
export function calibrate(plays,quality=.95,now=Date.now()){
 const eligible=plays.filter(p=>p&&p.comparable&&Number.isFinite(p.stars)&&p.stars>0&&Number.isFinite(p.accuracy)&&p.accuracy>=0&&p.accuracy<=1);
 const tracked=distinct(eligible.filter(p=>!['best','local-history'].includes(p.kind)&&now-Date.parse(p.date)<=42*864e5&&now-Date.parse(p.date)>=-864e5),true);
 const history=distinct(eligible.filter(p=>['best','local-history'].includes(p.kind)),false);
 const r=bins(tracked,quality),h=bins(history,quality);
 const hard=r.find(b=>b.n>=4&&(b.pass<.55||b.median<quality-.055))||null;
 const good=r.filter(b=>b.n>=4&&b.pass>=.7&&b.median>=quality-.035&&b.quality>=.35);
 const histGood=h.filter(b=>b.n>=4&&b.quality>=.55&&b.median>=quality-.012);
 let cap=null,source=null,selected=null;
 if(good.length){selected=good.at(-1);cap=Math.min(selected.max,Math.max(selected.topQuality,selected.topPass-.15));source='recent consistent results'}
 else if(histGood.length){selected=histGood.at(-1);cap=Math.min(selected.max,selected.topQuality);source='historical saved quality passes; recent actual attempts limit the recommendation'}
 else {const sparse=distinct(eligible.filter(p=>p.passed&&p.accuracy>=quality),false).map(p=>p.stars);if(sparse.length>=3){cap=median(sparse);source='provisional median of distinct quality passes'}}
 if(hard){const ceiling=Math.max(.5,hard.min+.05);cap=cap!==null?Math.min(cap,ceiling):null;}
 if(cap===null||!Number.isFinite(cap)||cap<.5)return {cap:null,range:null,bands:[],source:'insufficient comparable performance',recent:tracked.length,hard,selected,reason:'Connect scores or record several comparable actual plays before personal recommendations.'};
 cap=Math.floor((cap+1e-9)*100)/100;
 let floor=Math.max(.5,Math.round((cap-.4)*100)/100);
 const range={min:floor,max:cap,auto:true};
 const bands=[{min:Math.max(.5,cap-.7),max:Math.max(.5,cap-.3)},{min:floor,max:cap},{min:cap+.05,max:Math.max(cap+.05,Math.min(cap+.30,hard?hard.min+.30:cap+.30))}];
 return {cap,range,bands,source,recent:tracked.length,hard,selected,reason:'New-map recommendations stay at or below your playable ceiling. Stretch maps require a separate choice.'};
}
