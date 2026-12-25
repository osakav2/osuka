import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {merge,selected,cleanScore,normalize} from '../src/analysis.mjs';
import {calibrate} from '../src/calibration.mjs';
import {trajectory} from '../src/trajectory.mjs';
import {freshMaps,rankFresh} from '../src/recommendations.mjs';
test('large mixed synthetic history supports 500-play ladder without mode/key leakage',()=>{
 const now=Date.now(),scores=Array.from({length:10000},(_,i)=>({id:'sim-'+i,mapId:i+1,setId:20000+i,title:'Map '+i,mode:i%3===0?'osu':'mania',keys:i%3===1?4:7,stars:3.1+(i%10)*.005+Math.floor(i/1000)*.05,accuracy:.97,passed:true,comparable:true,kind:'recent',date:new Date(now-(10000-i)*5*60000).toISOString(),mods:[]}));
 const t=performance.now(),history=merge([],scores),scope=selected(history,'mania',4),cal=calibrate(scope,.95,now),forecast=trajectory(scope,{goal:5,quality:.95,now});
 assert.equal(history.length,10000);assert.ok(scope.length>3000&&scope.every(p=>p.mode==='mania'&&p.keys===4));assert.ok(cal.range);assert.equal(forecast.checkpoints.length,11);assert.ok(forecast.count>=500);assert.ok(forecast.checkpoints.every(c=>c.plays<=500));console.log('10k-score analysis took '+Math.round(performance.now()-t)+'ms (environment-specific, not a hard SLA)');
});
test('large catalog excludes all installed and played sets; never ranks outside range',()=>{
 const catalog=Array.from({length:10000},(_,i)=>({id:i+1,setId:Math.floor(i/2)+1,stars:3+i%200/100,mode:'mania',keys:4})),installed=catalog.slice(0,2000),played=catalog.slice(3000,3500).map(m=>({mapId:m.id,setId:m.setId}));
 const t=performance.now(),fresh=freshMaps(catalog,installed,played),ranked=rankFresh(fresh,{min:3.5,max:3.9,target:3.7,limit:100});
 assert.equal(fresh.length,7500);assert.equal(new Set(ranked.map(m=>m.setId)).size,ranked.length);assert.ok(ranked.every(m=>m.stars>=3.5&&m.stars<=3.9&&m.setId>1000&&!(m.setId>=1501&&m.setId<=1750)));console.log('10k-map filter/rank took '+Math.round(performance.now()-t)+'ms');
});
test('malformed boundary values never throw and never generate a trusted score URL',()=>{
 const cases=[null,undefined,true,false,42,[],{}, {date:'',mode:'mania'}, {date:new Date().toISOString(),mode:'mania',mapId:{toString:null},id:'bad',mods:[{},null]}, {date:new Date().toISOString(),mode:'osu',mapId:'javascript:alert(1)',title:'<script>bad</script>',accuracy:-1,passed:'false'},JSON.parse('{"mode":"mania","date":"bad","__proto__":{"bad":1}}')];
 for(const x of cases){assert.doesNotThrow(()=>normalize(x,'mania','recent'));const s=cleanScore(x);if(s)assert.ok(s.mapId===null||Number.isSafeInteger(s.mapId))}
});
