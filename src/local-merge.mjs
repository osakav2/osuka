const canonicalMods=x=>{const m=[...new Set(Array.isArray(x)?x:[])];if(m.includes('NC'))return m.filter(y=>y!=='DT').sort().join(',');if(m.includes('PF'))return m.filter(y=>y!=='SD').sort().join(',');return m.sort().join(',')};
export function combineLocalHistory(existing,saved){
 const out=Array.isArray(existing)?existing.filter(Boolean).slice():[],byId=new Map(),index=new Map();
 function addIndex(v,i){byId.set(v.mode+':'+v.id,i);if(!v.mapId||!Number.isFinite(Date.parse(v.date)))return;const key=v.mode+':'+v.mapId;if(!index.has(key))index.set(key,[]);index.get(key).push(i)}
 out.forEach(addIndex);let added=0,exact=0,matched=0,ambiguous=0;
 for(const p of saved??[]){if(!p||!p.id)continue;const exactIndex=byId.get(p.mode+':'+p.id);
 if(exactIndex!==undefined){const old=out[exactIndex];out[exactIndex]=old.kind==='local-history'?{...old,...p}:{...old,localSource:p.localSource,localStars:p.stars,localAccuracy:p.accuracy,localComparable:p.comparable===true,estimatedPP:p.estimatedPP??null,calculatedStars:p.calculatedStars??null,calculationSource:p.calculationSource??null,chartHash:p.chartHash,completionVerified:p.completionVerified,localMatched:p.localMatched};exact++;continue}
 const options=(index.get(p.mode+':'+p.mapId)??[]).filter(i=>{const q=out[i];return q.kind!=='local-history'&&Math.abs(Date.parse(q.date)-Date.parse(p.date))<=2000&&q.keys===p.keys&&Number.isFinite(q.accuracy)&&Number.isFinite(p.accuracy)&&Math.abs(q.accuracy-p.accuracy)<=.001&&canonicalMods(q.mods)===canonicalMods(p.mods)&&(q.misses==null||p.misses==null||q.misses===p.misses)&&(q.combo==null||p.combo==null||q.combo===p.combo)});
 if(options.length===1){const i=options[0],q=out[i];out[i]={...q,localSource:p.localSource,localStars:p.stars,localAccuracy:p.accuracy,localComparable:p.comparable===true,estimatedPP:p.estimatedPP??null,calculatedStars:p.calculatedStars??null,calculationSource:p.calculationSource??null,chartHash:p.chartHash,completionVerified:p.completionVerified,localMatched:p.localMatched};byId.set(p.mode+':'+p.id,i);matched++;continue}
 if(options.length>1){ambiguous++;continue}
 addIndex(p,out.length);out.push(p);added++;
 }
 return {plays:out,added,exact,matched,ambiguous};
}
export function localSearchLink(mode,keys,min,max){
 if(!['osu','mania'].includes(mode)||!Number.isFinite(min)||!Number.isFinite(max)||min<0||max>25||min>max||(mode==='mania'&&(!Number.isInteger(keys)||keys<1||keys>18)))return null;
 const q='stars>='+min.toFixed(2)+' stars<='+max.toFixed(2)+' status=ranked'+(mode==='mania'?' keys='+keys:'');
 return {query:q,url:'https://osu.ppy.sh/beatmapsets?'+new URLSearchParams({m:mode==='mania'?'3':'0',q}).toString()};
}
