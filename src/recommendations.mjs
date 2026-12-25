// Local library and recorded scores are exclusion sets, not training candidates.
const id=x=>x==null?'':String(x);
const positive=x=>(typeof x==='number'||typeof x==='string')&&Number.isSafeInteger(Number(x))&&Number(x)>0;
export function freshMaps(catalog,installed,plays){
 const maps=new Set(),sets=new Set();
 for(const [items,isLibrary] of [[installed,true],[plays,false]])for(const x of items){
   if(!x)continue;const mapId=x.mapId??(isLibrary?x.id:null);
   if(positive(mapId))maps.add(id(mapId));
   if(positive(x.setId))sets.add(id(x.setId));
 }
 return catalog.filter(m=>m&&positive(m.id)&&!m.installed&&!m.localRating&&!m.nsfw&&
   !maps.has(id(m.id))&&(!positive(m.setId)||!sets.has(id(m.setId))));
}
export function rankFresh(candidates,{min,max,target,weakness=null,slot=null,limit=30}){
 if(!Number.isFinite(min)||!Number.isFinite(max)||min>max||!Number.isFinite(target)||!Number.isFinite(limit)||limit<=0)return [];
 let a=candidates.filter(m=>m&&Number.isFinite(m.stars)&&m.stars>=min&&m.stars<=max);
 a=a.map(m=>{
  const matches=weakness&&Number.isFinite(m[weakness.key])&&m[weakness.key]>=weakness.cut;
  const score=Math.abs(m.stars-target)-(matches&&slot!==0?.55:0);
  const reason=matches&&slot!==0?'Targets '+weakness.name.toLowerCase():slot===0?'Clean accuracy practice':slot===2?'Stretch practice':'Difficulty matched to your range';
  return {...m,score,reason};
 }).sort((a,b)=>a.score-b.score||a.stars-b.stars);
 const seen=new Set(),out=[];
 for(const m of a){const key=m.setId?String(m.setId):'map:'+m.id;if(seen.has(key))continue;seen.add(key);out.push(m);if(out.length>=limit)break;}
 return out;
}
