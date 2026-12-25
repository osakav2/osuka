// Offline licensed difficulty engine, isolated from renderer, no network/file access.
import {parentPort} from 'node:worker_threads';import * as rosu from 'rosu-pp-js';
const finite=(x,lo,hi)=>typeof x==='number'&&Number.isFinite(x)&&x>=lo&&x<=hi;
parentPort.on('message',({id,bytes,mods=0,mode,score=null})=>{
 let map,diff,attrs,perf,perfAttrs;
 try{
  if(!(bytes instanceof Uint8Array)||bytes.byteLength<10||bytes.byteLength>4*1024*1024||!Number.isSafeInteger(mods)||mods<0||mods>0x7fffffff)throw Error('Unsupported map or modifiers');
  map=new rosu.Beatmap(bytes);
  if(map.nObjects>30000||map.nObjects<1||map.isSuspicious())throw Error('Suspicious or oversized chart');
  if(mode==='mania'&&map.mode!==rosu.GameMode.Mania||mode==='osu'&&map.mode!==rosu.GameMode.Osu)throw Error('Mode conversion not verified');
  diff=new rosu.Difficulty({mods,lazer:false});attrs=diff.calculate(map);
  const stars=attrs.stars;if(!finite(stars,0,30))throw Error('Invalid difficulty result');
  let pp=null;
  if(score&&finite(score.accuracy,0,1)&&Number.isSafeInteger(score.combo)&&score.combo>=0&&score.counts){
   const c=score.counts,fields=[c.great,c.perfect,c.good,c.ok,c.meh,c.miss];if(fields.every(v=>Number.isSafeInteger(v)&&v>=0&&v<=300000)){
    const args={mods,lazer:false,combo:score.combo,nGeki:c.perfect,nKatu:c.good,n300:c.great,n100:c.ok,n50:c.meh,misses:c.miss};
    if(mode==='osu'&&Number.isSafeInteger(score.score)&&score.score>=0)args.legacyTotalScore=score.score;
    perf=new rosu.Performance(args);perfAttrs=perf.calculate(attrs);if(finite(perfAttrs.pp,0,100000))pp=perfAttrs.pp;
   }
  }
  parentPort.postMessage({id,ok:true,stars,pp,objects:map.nObjects,bpm:map.bpm,algorithm:'rosu-pp-js 4.0.1 (stable)'});
 }catch{parentPort.postMessage({id,ok:false,error:'Chart calculation unavailable; no rating guessed.'});}
 finally{for(const x of [perfAttrs,perf,attrs,diff,map]){try{x?.free?.()}catch{}}}
});
