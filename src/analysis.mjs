export const modeOf=x=>x==='mania'?'mania':'osu';
export const num=(x,d=null)=>(typeof x==='number'||typeof x==='string'&&x.trim()!=='')&&Number.isFinite(Number(x))?Number(x):d;
export const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
export const quantile=(a,p)=>{if(!a.length)return null;const v=[...a].sort((a,b)=>a-b),i=(v.length-1)*p;return v[Math.floor(i)]+(v[Math.ceil(i)]-v[Math.floor(i)])*(i%1)};
export const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
export const modsOf=s=>Array.isArray(s?.mods)?s.mods.slice(0,20).map(x=>typeof x==='string'?x:x?.acronym).filter(x=>typeof x==='string'&&/^[A-Z0-9]{1,6}$/.test(x)):[];
const modifying=new Set(['DT','NC','HT','DC','HR','EZ','DA','FL','HD','FI','MR','RD','4K','7K','1K','2K','3K','5K','6K','8K','9K','10K','AT','RX','AP','SO','TP','WU','WD','AS','AC','TC','BR','AD','BU','SY','DP','SW']);
const text=(x,d='',max=300)=>typeof x==='string'?x.slice(0,max):d;
export const positiveId=x=>{const n=num(x);return Number.isSafeInteger(n)&&n>0?n:null};
const bounded=(x,min,max)=>{const n=num(x);return n!==null&&n>=min&&n<=max?n:null};
const yes=x=>x===true||x===1||x==='true'||x==='1';
export const htmlEscape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Only explicitly supported score fields cross storage/import boundaries.
export function cleanScore(x){
 if(!x||typeof x!=='object'||!['osu','mania'].includes(x.mode))return null;
 const time=typeof x.date==='string'?Date.parse(x.date):NaN;if(!Number.isFinite(time)||time>Date.now()+864e5)return null;
 const accuracy=num(x.accuracy),acc=accuracy===null?null:bounded(accuracy>1?accuracy/100:accuracy,0,1);
 const mapId=positiveId(x.mapId??x.mapid),title=text(x.title,'Unknown beatmap');
 const id=(typeof x.id==='string'&&x.id.trim()||typeof x.id==='number'&&Number.isFinite(x.id))?String(x.id).slice(0,256):'import:'+x.mode+':'+(mapId??title)+':'+x.date+':'+(acc??'');
 const mods=modsOf(x),baseStars=bounded(x.baseStars,.1,30),stars=bounded(x.stars,.1,30);
 const kind=['recent','best','manual','local-history'].includes(x.kind)?x.kind:'recent';
 let comparable=x.comparable!==false&&x.comparable!=='false'&&x.comparable!==0&&x.comparable!=='0';
 if(x.mods!=null&&(!Array.isArray(x.mods)||x.mods.length!==mods.length))comparable=false;
 if(mods.some(m=>modifying.has(m))&&!(x.comparable===true&&baseStars!==null&&stars!==null&&baseStars!==stars))comparable=false;
 return {id,mode:x.mode,score:bounded(x.score,0,4294967295),localSource:x.localSource==='stable'?'stable':null,localStars:bounded(x.localStars??(x.kind==='local-history'?x.stars:null),.1,30),localAccuracy:bounded(x.localAccuracy??(x.kind==='local-history'?x.accuracy:null),0,1),localComparable:x.localComparable===true||x.kind==='local-history'&&x.comparable===true,estimatedPP:bounded(x.estimatedPP,0,100000),calculatedStars:bounded(x.calculatedStars,.1,30),calculationSource:typeof x.calculationSource==='string'?x.calculationSource.slice(0,100):null,chartHash:typeof x.chartHash==='string'&&/^[a-f0-9]{32}$/i.test(x.chartHash)?x.chartHash.toLowerCase():null,localMatched:x.localMatched===true,completionVerified:x.completionVerified===true,mapId,setId:positiveId(x.setId),title,artist:text(x.artist),version:text(x.version),date:new Date(time).toISOString(),stars,baseStars,comparable,accuracy:acc,passed:yes(x.passed),misses:bounded(x.misses,0,1e7),combo:bounded(x.combo,0,1e7),pp:bounded(x.pp,0,1e6),mods,keys:x.mode==='mania'?bounded(x.keys,1,18):null,bpm:bounded(x.bpm,0,10000),ar:bounded(x.ar,0,20),od:bounded(x.od,0,20),length:bounded(x.length,1,86400),density:bounded(x.density,0,1000),kind,cover:text(x.cover,'',2000),nsfw:yes(x.nsfw),grade:text(x.grade,'',8)||null,hitStats:Object.fromEntries(['great','perfect','good','ok','meh','miss'].map(k=>[k,bounded(x.hitStats?.[k],0,1e7)??0])),creator:text(x.creator),playTime:bounded(x.playTime,0,86400)};
}
export function cleanProfile(x){
 if(!x||!positiveId(x.id)||typeof x.username!=='string'||!x.username.trim())return null;
 return {id:positiveId(x.id),username:text(x.username,'',64),avatar:text(x.avatar,'',2000),cover:text(x.cover,'',2000),country:text(x.country,'',3),pp:num(x.pp),rank:positiveId(x.rank),accuracy:num(x.accuracy),playCount:num(x.playCount),playTime:num(x.playTime)};
}
export function cleanMap(x){
 if(!x||typeof x!=='object'||!['osu','mania'].includes(x.mode))return null;
 const id=positiveId(x.id)??(x.installed===true&&typeof x.id==='string'&&/^local:[a-f0-9]{1,64}$/i.test(x.id)?x.id:null);
 const stars=bounded(x.stars,.1,30);if(!id||stars===null)return null;
 return {id,mapId:positiveId(x.mapId)??positiveId(id),setId:positiveId(x.setId),title:text(x.title,'Unknown beatmap'),artist:text(x.artist),version:text(x.version),creator:text(x.creator),mode:x.mode,stars,keys:x.mode==='mania'?bounded(x.keys,1,18):null,bpm:bounded(x.bpm,0,10000),ar:bounded(x.ar,0,20),od:bounded(x.od,0,20),length:bounded(x.length,0,86400),density:bounded(x.density,0,1000),cover:text(x.cover,'',2000),nsfw:yes(x.nsfw),installed:x.installed===true,localRating:x.localRating===true};
}
export function normalize(s,mode,kind='recent'){
 if(!s||typeof s!=='object'||!['osu','mania'].includes(mode||s.mode||s.beatmap?.mode))return null;

 const b=s.beatmap||{},set=s.beatmapset||b.beatmapset||{},m=modeOf(mode||s.mode||b.mode),mods=modsOf(s);
 const stats=s.statistics||{};
 const misses=num(stats.miss??stats.count_miss);
 const date=s.ended_at||s.created_at||s.date;
 const stars=num(s.stars??b.difficulty_rating);
 const total=num(b.count_circles,0)+num(b.count_sliders,0)+num(b.count_spinners,0);
 const length=num(b.hit_length??b.total_length);
 const acc=num(s.accuracy);
 const passed=typeof s.passed==='boolean'?s.passed:['X','XH','S','SH','A','B','C','D'].includes(s.rank);
 const keys=m==='mania'?num(b.cs??s.keys):null;
 const adjusted=num(s.adjusted_stars),rawId=s.id??s.score_id;
 // Untrusted JSON objects can shadow toString/valueOf; never implicitly
 // coerce them into score identifiers or abort an entire imported batch.
 const id=(typeof rawId==='string'&&rawId.trim()||typeof rawId==='number'&&Number.isFinite(rawId))?rawId:[m,positiveId(b.id??s.mapId)??'',typeof date==='string'?date.slice(0,128):'',acc??'',mods.join('')].join(':');
 return cleanScore({id,mode:m,mapId:num(b.id??s.mapId),setId:num(b.beatmapset_id??set.id),title:set.title??s.title??'Unknown beatmap',artist:set.artist??s.artist??'',version:b.version??s.version??'',date,stars:adjusted??stars,baseStars:stars,comparable:(s.mods==null||Array.isArray(s.mods)&&s.mods.length===mods.length)&&(adjusted!==null||!mods.some(x=>modifying.has(x))),accuracy:acc===null?null:acc>1?acc/100:acc,passed,misses,combo:num(s.max_combo),pp:num(s.pp),mods,keys,bpm:num(b.bpm),ar:num(b.ar),od:num(b.accuracy),length,density:length&&total>0?total/length:null,kind,cover:set.covers?.['card@2x']??set.covers?.card??s.cover,nsfw:set.nsfw??s.nsfw??false,grade:s.rank??null,hitStats:{great:num(stats.great??stats.count_300,0),perfect:num(stats.perfect??stats.count_geki,0),good:num(stats.good??stats.count_katu,0),ok:num(stats.ok??stats.count_100,0),meh:num(stats.meh??stats.count_50,0),miss:num(stats.miss??stats.count_miss,0)},creator:set.creator??'',playTime:num(s.playTime??b.hit_length)});
}
export function merge(old,added){
 const m=new Map();
 for(const x of [...(Array.isArray(old)?old:[]),...(Array.isArray(added)?added:[])]){
 const p=cleanScore(x);if(!p)continue;const key=p.mode+':'+p.id,oldP=m.get(key);
 m.set(key,{...oldP,...p,kind:p.kind==='recent'||oldP?.kind==='recent'?'recent':p.kind});
 }
 return [...m.values()].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
}
export const threshold=(mode,quality)=>quality??(mode==='mania'?.95:.90);
export function selected(plays,mode,keys){return plays.filter(p=>p.mode===mode&&(mode!=='mania'||!keys||p.keys===keys));}
export function evidence(plays,acc){
 const items=plays.filter(p=>p&&p.comparable&&Number.isFinite(p.stars)&&p.stars>0&&Number.isFinite(p.accuracy)&&p.accuracy>=0&&p.accuracy<=1);
 const good=items.filter(p=>p.passed&&p.accuracy>=acc);
 const distinct=new Map();for(const p of good)if((distinct.get(p.mapId||p.title)?.stars??0)<p.stars)distinct.set(p.mapId||p.title,p);
 const sorted=[...distinct.values()].sort((a,b)=>b.stars-a.stars);
 return {items,good,distinct:sorted,level:sorted.length>=3?sorted[2].stars:null,peak:sorted[0]?.stars??null};
}
export function trend(plays,acc){
 // Build independent weekly points, each based on the 3rd-hardest distinct quality pass.
 // Best-score history is selection-biased, so trend uses captured recent / manual attempts only.
 const bucket=new Map();for(const p of plays){if(!p||['best','local-history'].includes(p.kind)||!p.comparable)continue;const d=Date.parse(p.date);if(!Number.isFinite(d))continue;const day=Math.floor(d/864e5),w=Math.floor((day+3)/7)*7-3; if(!bucket.has(w))bucket.set(w,[]);bucket.get(w).push(p);}
 const points=[...bucket].sort((a,b)=>a[0]-b[0]).map(([day,ps])=>({day,level:evidence(ps,acc).level,count:ps.length})).filter(p=>p.level!==null).slice(-52);
 const slopes=[];for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++)slopes.push((points[j].level-points[i].level)/(points[j].day-points[i].day)*7);
 return {points,slope:quantile(slopes,.5),low:quantile(slopes,.25),high:quantile(slopes,.75)};
}
export function forecast(plays,mode,goal,acc,weeksPerWeek=1){
 const recent=plays.filter(p=>p&&!['best','local-history'].includes(p.kind)&&Date.parse(p.date)>=Date.now()-42*864e5&&Date.parse(p.date)<=Date.now()+864e5);
 const cur=evidence(recent,acc),historical=evidence(plays,acc),t=trend(plays,acc);
 const result={...t,level:cur.level,peak:historical.peak,goal,acc,count:recent.length,remaining:null,confidence:'Insufficient',weeks:null,range:null,reason:''};
 const lastDay=t.points.at(-1)?.day, span=t.points.length?lastDay-t.points[0].day:0;
 if(cur.level!==null&&cur.level>=goal){return {...result,weeks:0,range:[0,0],confidence:'Observed',remaining:0,reason:'At least 3 distinct recent maps at or above the target accuracy and stars.'};}
 if(cur.level===null){result.reason='Pass at least 3 distinct maps at the chosen accuracy in the last six weeks.';return result;}
 result.remaining=Math.max(0,goal-cur.level);
 if(t.points.length<4||span<21||recent.length<20){result.reason='Need at least four recorded weeks with 3 qualifying maps per week and 20 recent attempts. Top scores alone do not measure progression.';return result;}
 if(t.slope<=0||t.low<=0){result.reason='Improvement is flat or inconsistent; no reliable date yet. Train your weakest band, then reassess.';return result;}
 const weeks=result.remaining/(t.slope*weeksPerWeek);
 if(!Number.isFinite(weeks)||weeks>52){result.reason='Projection is beyond the 52-week useful horizon. Set a closer milestone.';return result;}
 result.weeks=weeks;result.range=[Math.max(1,Math.floor(result.remaining/(t.high*weeksPerWeek))),Math.min(104,Math.max(1,Math.ceil(result.remaining/(t.low*weeksPerWeek))))];result.confidence=t.points.length>=8?'Moderate':'Low';result.reason='Conditional on your observed weekly trend and similar practice consistency. This is a scenario, not a guaranteed date.';return result;
}
export function weaknesses(plays,mode,level=null,goalAcc=mode==='mania'?.95:.90){
 const eligible=plays.filter(p=>p&&!['best','local-history'].includes(p.kind)&&p.comparable&&Number.isFinite(p.stars)&&p.stars>0&&Number.isFinite(p.accuracy)&&p.accuracy>=0&&p.accuracy<=1&&p.mapId);
 const tests=mode==='mania'?[['High BPM','bpm',175,'Tempo exposure; practise faster charts near your current stars.'],['Dense charts','density',6,'Repeated dense note patterns.'],['Long charts','length',150,'Endurance across longer charts.'],['Tight timing','od',8,'Accuracy at a tighter timing window.']]:[['High approach rate','ar',9,'Reading at a faster approach rate.'],['High BPM','bpm',180,'Tempo exposure; practise slightly faster maps.'],['Dense charts','density',3,'Handling higher note density.'],['Long maps','length',180,'Consistency and endurance.'],['Tight timing','od',8,'Accuracy at a tighter timing window.']];
 const a=eligible.filter(p=>level===null||Math.abs(p.stars-level)<=.75).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,1000);
 return tests.map(([name,key,cut,hint])=>{
  // Aggregate per map first: repeated retries must not dominate a skill score.
  const groups=new Map();for(const p of a){if(!Number.isFinite(p[key]))continue;const x=groups.get(p.mapId)||{stars:p.stars,value:p[key],outcome:[]};x.outcome.push(p.passed&&p.accuracy>=goalAcc?1:0);groups.set(p.mapId,x)}
  const high=[...groups.values()].filter(p=>p.value>=cut),low=[...groups.values()].filter(p=>p.value<cut);
  const n=high.length,other=low.length;
  if(n<4||other<4)return{name,key,cut,hint,n,other,delta:null};
  // Match high and low maps by closest star rating, without reusing maps.
  let remaining=[...low],pairs=[];for(const h of high){let best=-1,dist=.351;remaining.forEach((l,i)=>{let diff=Math.abs(h.stars-l.stars);if(diff<dist){dist=diff;best=i}});if(best>=0){let l=remaining.splice(best,1)[0];pairs.push(avg(l.outcome)-avg(h.outcome))}}
  return{name,key,cut,hint,n,other,matched:pairs.length,delta:pairs.length>=4?avg(pairs)*100:null};
 }).sort((a,b)=>(b.delta??-999)-(a.delta??-999));
}
export function plan(level,goal,weekMinutes){const baseline=level??Math.max(.5,Math.min(goal-0.3,2));const routine=Math.round(weekMinutes*.55),weak=Math.round(weekMinutes*.30);return [{label:'Foundation',share:55,minutes:routine,min:Math.max(.5,baseline-.55),max:Math.max(.6,baseline-.15),desc:'Clean runs, stable accuracy; do not grind failed maps.'},{label:'Targeted practice',share:30,minutes:weak,min:Math.max(.5,baseline-.2),max:baseline+.15,desc:'Work on the weakest observed comparable difficulty band.'},{label:'Stretch',share:15,minutes:Math.max(0,weekMinutes-routine-weak),min:Math.max(.5,baseline+.1),max:Math.max(baseline+.2,Math.min(goal,baseline+.55)),desc:'Try slightly harder charts; stop if accuracy drops repeatedly.'}];}
