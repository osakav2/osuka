// Play-count based progress estimate. No fabricated time range from sparse/flat data.
const q=(xs,p)=>{if(!xs.length)return null;let a=[...xs].sort((a,b)=>a-b),i=(a.length-1)*p;return a[Math.floor(i)]+(a[Math.ceil(i)]-a[Math.floor(i)])*(i%1);};
const unique=p=>String(p.mapId||p.title||p.id||'');
const sensible=p=>p&&!['best','local-history'].includes(p.kind)&&p.comparable&&Number.isFinite(p.stars)&&p.stars>0&&Number.isFinite(p.accuracy)&&p.accuracy>=0&&p.accuracy<=1&&Number.isFinite(Date.parse(p.date));
const round10=n=>Math.max(1,Math.ceil(n/10)*10);
export function suggestPace(plays,minutes=210){
 const lengths=plays.filter(p=>sensible(p)&&Number.isFinite(p.length)&&p.length>=15&&p.length<=900).map(p=>p.length);
 const perPlay=(q(lengths,.5)??150)/60+.5;
 minutes=Number.isFinite(minutes)&&minutes>0?minutes:210;return Math.max(5,Math.min(500,Math.round(minutes/perPlay/5)*5));
}
export const CHECKPOINTS=Object.freeze([30,50,100,150,200,250,300,350,400,450,500]);
// Actual checkpoints use their ten-map group's qualifying level; future rows are
// conditional projections, never fabricated if there is no stable trend.
export function checkpointLadder(blocks,count,uniqueMaps,sessions,pace){
 const byPlay=new Map(blocks.map(b=>[b.x,b])),points=blocks.filter(b=>Number.isFinite(b.level)).slice(-100),latest=points.at(-1),slopes=[];
 for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++)slopes.push((points[j].level-points[i].level)/(points[j].x-points[i].x));
 const lower=q(slopes,.25),upper=q(slopes,.75),canProject=count>=30&&uniqueMaps>=10&&points.length>=3&&blocks.at(-1)?.level!=null&&lower>0&&upper>0;
 return CHECKPOINTS.map(plays=>{
  const actual=byPlay.get(plays);
  if(plays<=count)return {plays,remaining:0,status:actual?.level!=null?'observed':'completed',level:actual?.level??null,range:null,reason:actual?.level!=null?'Observed: third-hardest qualifying map in this group.':'Completed, but fewer than three qualifying maps in this group.'};
  const remaining=plays-count;
  if(!canProject)return {plays,remaining,status:'pending',level:null,range:null,reason:'Need more qualifying plays and a positive trend.'};
  const distance=plays-latest.x,early=count<100||sessions<3;
  // No projection past two sample lengths ahead, or beyond a useful 156-week horizon.
  if(distance>count*2||remaining/pace>156)return {plays,remaining,status:'pending',level:null,range:null,reason:'Too far beyond the observed sample to estimate reliably.'};
  const cap=Math.max(latest.level,25),lo=Math.min(cap,latest.level+distance*lower*(early?.65:.85)),hi=Math.min(cap,latest.level+distance*upper*(early?1.5:1.15));
  return {plays,remaining,status:'projected',level:null,range:[Math.round(lo*100)/100,Math.round(Math.max(lo,hi)*100)/100],reason:early?'Conditional / low confidence':'Conditional / moderate confidence'};
 });
}
export function trajectory(plays,{goal=5,quality=.95,mapsPerWeek=null,minutes=210,now=Date.now()}={}){
 goal=Number.isFinite(goal)&&goal>=.1&&goal<=30?goal:5;quality=Number.isFinite(quality)&&quality>=0&&quality<=1?quality:.95;
 const pace=Number.isFinite(mapsPerWeek)&&mapsPerWeek>=1?Math.max(1,Math.min(1500,mapsPerWeek)):suggestPace(plays,minutes);
 const scored=plays.filter(p=>sensible(p)&&now-Date.parse(p.date)>=-864e5&&now-Date.parse(p.date)<=90*864e5).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
 // IDs deduplicate synced scores; repeated copies of one map within a ten-map block
 // do not count as ten independent observations.
 const seenScores=new Set(),accepted=[],deduped=[],blocks=[];let current=[],keys=new Set(),sessions=0,last=null;
 for(const p of scored){const id=String(p.id||[unique(p),p.date,p.accuracy].join(':'));if(seenScores.has(id))continue;seenScores.add(id);deduped.push(p);
 let time=Date.parse(p.date);if(last===null||time-last>=45*60e3)sessions++;last=time;
 let k=unique(p);if(!k||keys.has(k))continue;accepted.push(p);current.push(p);keys.add(k);
 if(current.length===10){const good=current.filter(v=>v.passed&&v.accuracy>=quality).sort((a,b)=>b.stars-a.stars);blocks.push({x:accepted.length,level:good.length>=3?good[2].stars:null,good:good.length});current=[];keys=new Set();}
 }
 const count=accepted.length,uniqueMaps=new Set(accepted.map(unique)).size,points=blocks.filter(b=>b.level!==null),lastBlock=blocks.at(-1),latest=points.at(-1);
 const good=new Map();for(let p of deduped){if(now-Date.parse(p.date)>42*864e5||!p.passed||p.accuracy<quality)continue;const k=unique(p);if((good.get(k)?.stars??0)<p.stars)good.set(k,p)}
 const currentLevel=[...good.values()].map(p=>p.stars).sort((a,b)=>b-a)[2]??null;
 const result={checkpoints:checkpointLadder(blocks,count,uniqueMaps,sessions,pace),goal,quality,pace,paceEstimated:!Number.isFinite(mapsPerWeek)||mapsPerWeek<1,count,uniqueMaps,sessions,blocks,qualifyingBlocks:points.length,level:currentLevel,early:30,strong:100,confidence:'Collecting data',playsNeeded:null,playRange:null,weeks:null,range:null,rate:null,reason:''};
 if(currentLevel!==null&&currentLevel>=goal)return {...result,confidence:'Observed',playsNeeded:0,playRange:[0,0],weeks:0,range:[0,0],reason:'Three distinct recent maps already meet the chosen star and accuracy target.'};
 if(count<30||uniqueMaps<10){result.reason='Collect '+Math.max(0,30-count)+' more comparable plays to reach the minimum sample. The estimate also needs 3 qualifying ten-map groups and a positive trend.';return result;}
 if(points.length<3||lastBlock?.level==null){result.reason='Enough plays, but fewer than three ten-map groups prove three reliable passes at this accuracy, or the latest group did not qualify. Practise within your calibrated range and keep tracking.';return result;}
 const slopes=[],recentPoints=points.slice(-100);for(let i=0;i<recentPoints.length;i++)for(let j=i+1;j<recentPoints.length;j++)slopes.push((recentPoints[j].level-recentPoints[i].level)/(recentPoints[j].x-recentPoints[i].x));
 const rate=q(slopes,.5),upper=q(slopes,.75),lower=q(slopes,.25);
 result.rate=rate===null?null:rate*100;
 if(rate===null||rate<=0||lower<=0||!latest){result.confidence='Trend unclear';result.reason='Your groups do not show consistent improvement yet. More plays alone will not justify a date until the difficulty trend rises.';return result;}
 const level=latest.level,gap=Math.max(0,goal-level),medianPlays=round10(gap/rate),lowPlays=round10(gap/upper),highPlays=round10(gap/lower);
 // Widen the early estimate because a few blocks can reflect map selection or a warm-up.
 const early=count<100||sessions<3,lo=Math.max(1,Math.floor(lowPlays*(early?.75:1)/10)*10),hi=Math.max(lo,Math.ceil(highPlays*(early?1.5:1)/10)*10);
 if(!Number.isFinite(hi)||medianPlays/pace>104||hi/pace>156){result.confidence='Far extrapolation';result.reason='The target is too far beyond the observed progression trend for a useful date. Try a nearer milestone first.';return result;}
 return {...result,level,confidence:early?'Early / low':'Moderate',playsNeeded:medianPlays,playRange:[lo,hi],weeks:medianPlays/pace,range:[lo/pace,hi/pace],reason:'Conditional on this observed improvement per comparable play and your chosen weekly pace. A positive trend can flatten as you progress.'};
}
