import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanScore,cleanMap,cleanProfile,normalize,merge,selected,evidence,weaknesses,htmlEscape,num} from '../src/analysis.mjs';
import {calibrate} from '../src/calibration.mjs';
import {freshMaps,rankFresh} from '../src/recommendations.mjs';
import {trajectory,suggestPace,CHECKPOINTS} from '../src/trajectory.mjs';

const now=Date.now();
const score=(i,extra={})=>({id:'s'+i,mode:'mania',keys:4,mapId:1000+i,setId:2000+i,title:'Map '+i,date:new Date(now-10*864e5+i*60e3).toISOString(),stars:4,accuracy:.97,passed:true,comparable:true,kind:'recent',mods:[],length:150,...extra});
const raw=(extra={})=>({id:42,beatmap:{id:99,mode:'mania',cs:4,difficulty_rating:4.2,beatmapset_id:44},beatmapset:{title:'Title',artist:'Artist'},accuracy:.98,passed:true,rank:'S',created_at:new Date(now).toISOString(),mods:[],...extra});
const map=(i,extra={})=>({id:i,setId:i+100,title:'Map '+i,mode:'mania',keys:4,stars:3.8,...extra});
function growth(blocks=3){return Array.from({length:blocks*10},(_,i)=>score(i,{stars:3+Math.floor(i/10)*.1,date:new Date(now-(blocks-Math.floor(i/10))*864e5+(i%10)*180e3).toISOString()}));}

test('normalizes official osu and mania scores without mixing keys or modes',()=>{
 const m=normalize(raw(),'mania');assert.equal(m.keys,4);assert.equal(m.mapId,99);assert.equal(m.stars,4.2);
 const o=normalize(raw({beatmap:{mode:'osu',id:100,difficulty_rating:5}}),'osu');assert.equal(o.keys,null);
 const mixed=merge([], [m,o,score(1,{keys:7}),score(2)]);
 assert.equal(selected(mixed,'mania',4).length,2);assert.equal(selected(mixed,'mania',7).length,1);assert.equal(selected(mixed,'osu',4).length,1);
});
test('deduplicates within mode but preserves colliding legacy score IDs across modes',()=>{
 const m=score(1),o=score(1,{mode:'osu',keys:null});const all=merge([m],[{...m,kind:'best'},o]);
 assert.equal(all.length,2);assert.equal(all.find(s=>s.mode==='mania').kind,'recent');
});
test('malformed unsupported score inputs cannot crash parsing or forge a map URL',()=>{
 for(const x of [null,undefined,123,{},[],{mode:'taiko'},score(1,{date:'no date'}),score(1,{date:new Date(now+5*864e5).toISOString()})])assert.equal(cleanScore(x),null);
 assert.equal(normalize(null,'mania'),null);
 const p=cleanScore(score(1,{mapId:'1" onclick="alert(1)',setId:{x:1},grade:{},mods:[null,{}],title:'<img onerror=alert(1)>'}));
 assert.equal(p.mapId,null);assert.equal(p.setId,null);assert.equal(p.grade,null);assert.deepEqual(p.mods,[]);assert.equal(p.comparable,false);assert.equal(htmlEscape(p.title),'&lt;img onerror=alert(1)&gt;');
 assert.equal(htmlEscape('"&\'<>'),'&quot;&amp;&#39;&lt;&gt;');assert.equal(cleanProfile({id:1,username:{}}),null);assert.equal(cleanProfile({id:'1',username:'<script>'}).id,1);
});
test('numeric validation rejects boolean, empty, nonfinite, invalid stars and accuracy',()=>{
 for(const x of [null,'',' ',undefined,true,false,{},[],Infinity,NaN])assert.equal(num(x),null);
 assert.equal(cleanScore(score(1,{stars:-1,accuracy:999})).stars,null);assert.equal(cleanScore(score(1,{accuracy:999})).accuracy,null);
 assert.equal(cleanScore(score(1,{accuracy:'95'})).accuracy,.95);
 assert.equal(cleanScore(score(1,{passed:'false'})).passed,false);
});
test('modified or malformed unadjusted scores are not comparable',()=>{
 assert.equal(normalize(raw({mods:[{acronym:'DT'}]}),'mania').comparable,false);
 assert.equal(normalize(raw({mods:[null]}),'mania').comparable,false);
 assert.equal(normalize(raw({mods:[{acronym:'DT'}],adjusted_stars:5.1}),'mania').comparable,true);
});
test('zero or sparse evidence gives no personalized calibration',()=>{
 assert.equal(calibrate([]).cap,null);assert.equal(calibrate([score(1),score(2)]).cap,null);
 assert.equal(evidence([score(1),score(1),score(1)],.95).level,null);
 assert.equal(evidence([score(1),score(2),score(3)],.95).level,4);
});
test('recent struggles limit a high historical best to a safe training range',()=>{
 const old=Array.from({length:6},(_,i)=>score(i,{stars:4.8,kind:'best'})),recent=Array.from({length:6},(_,i)=>score(i+10,{stars:4.2,accuracy:.8,passed:false}));
 const c=calibrate([...old,...recent]);assert.ok(c.range);assert.ok(c.cap<=4.05);assert.ok(c.range.min<=c.range.max);
 assert.ok(c.bands[2].max>=c.bands[2].min);
});
test('normal pool is calibrated while stretch remains separately selectable',()=>{
 const c=calibrate(Array.from({length:8},(_,i)=>score(i,{stars:3.8+i*.02})));
 assert.ok(c.range.max<=4);assert.ok(c.bands[2].min>c.cap);
 const candidates=[map(1,{stars:3.6}),map(2,{stars:c.cap}),map(3,{stars:4.5})];
 assert.deepEqual(rankFresh(candidates,{...c.range,target:3.8}).map(m=>m.id).sort(),[1,2]);
 assert.deepEqual(rankFresh(candidates,{min:4,max:3,target:4}),[]);
});
test('owned set, map, played set, inappropriate art, and duplicate sets are excluded',()=>{
 const catalog=[map(1),map(2,{setId:101}),map(3),map(4,{setId:104}),map(5,{setId:104}),map(6,{nsfw:true}),map(7,{localRating:true}),map(8),map(9)];
 const fresh=freshMaps(catalog,[map(1),{id:3}], [{mapId:8,setId:109},{id:'4',mapId:null}]);
 assert.deepEqual(fresh.map(m=>m.id),[4,5]);
 assert.equal(rankFresh(fresh,{min:3,max:4,target:3.8}).length,1);
 assert.equal(cleanMap(map('x')),null);
});
test('no-data or best-only scores do not invent dates/checkpoint levels',()=>{
 for(const history of [[],growth().map(p=>({...p,kind:'best'}))]){
 const t=trajectory(history,{now});assert.equal(t.count,0);assert.equal(t.weeks,null);assert.deepEqual(t.checkpoints.map(c=>c.plays),CHECKPOINTS);assert.ok(t.checkpoints.every(c=>c.status==='pending'&&c.range===null));
 }
});
test('30 comparable plays with stable growth yield early ETA and checkpoint ladder',()=>{
 const t=trajectory(growth(),{goal:5,now,mapsPerWeek:50});
 assert.equal(t.count,30);assert.equal(t.qualifyingBlocks,3);assert.ok(t.weeks>0);assert.equal(t.confidence,'Early / low');
 const a=t.checkpoints[0],b=t.checkpoints[1],c=t.checkpoints[2];
 assert.equal(a.status,'observed');assert.equal(a.level,3.2);assert.equal(a.remaining,0);assert.equal(b.status,'projected');assert.equal(b.remaining,20);assert.ok(b.range[0]<=b.range[1]);assert.ok(b.range[0]>a.level);assert.equal(c.status,'pending');
});
test('more data expands projected checkpoint horizon and qualifying counts',()=>{
 const t=trajectory(growth(10),{goal:6,now});assert.equal(t.count,100);
 assert.equal(t.checkpoints.find(c=>c.plays===100).status,'observed');assert.equal(t.checkpoints.find(c=>c.plays===150).status,'projected');assert.equal(t.checkpoints.find(c=>c.plays===300).status,'projected');assert.equal(t.checkpoints.at(-1).status,'pending');
});
test('flat trend and failed blocks never emit future star ranges',()=>{
 const t=trajectory(growth().map(p=>({...p,stars:3.8})),{now});assert.equal(t.weeks,null);assert.equal(t.confidence,'Trend unclear');
 assert.equal(t.checkpoints[0].status,'observed');assert.ok(t.checkpoints.slice(1).every(c=>c.range===null));
 const failed=trajectory(growth().map(p=>({...p,passed:false})),{now});assert.equal(failed.checkpoints[0].status,'completed');assert.equal(failed.checkpoints[0].level,null);assert.equal(failed.weeks,null);
});
test('retries and duplicate scores cannot inflate sample, but real later retry passes count toward observed goal',()=>{
 const repeated=Array.from({length:40},(_,i)=>score(i,{mapId:12}));assert.equal(trajectory(repeated,{now}).count,1);
 const first=[1,2,3].map(i=>score(i,{stars:5,passed:false})),retry=[1,2,3].map(i=>score(i+10,{mapId:1000+i,stars:5,passed:true}));
 const t=trajectory([...first,...retry,...retry],{now});assert.equal(t.count,3);assert.equal(t.confidence,'Observed');assert.equal(t.playsNeeded,0);
});
test('pace changes conditional ETA but not estimated remaining plays',()=>{
 const a=trajectory(growth(),{now,mapsPerWeek:20}),b=trajectory(growth(),{now,mapsPerWeek:80});
 assert.equal(a.playsNeeded,b.playsNeeded);assert.equal(a.weeks,b.weeks*4);assert.ok(Number.isFinite(suggestPace([],NaN)));
});
test('metadata weakness reports insufficient evidence with unmatched difficulty',()=>{
 const p=[...Array.from({length:5},(_,i)=>score(i,{bpm:200,stars:4})),...Array.from({length:5},(_,i)=>score(i+10,{bpm:100,stars:5}))];
 assert.equal(weaknesses(p,'mania').find(x=>x.key==='bpm').delta,null);
});
