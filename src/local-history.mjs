import fs from 'node:fs/promises';import path from 'node:path';import {createHash} from 'node:crypto';
import {readOsuDb} from './osu-db.mjs';import {stablePlayer,readScoresDb,readReplayHeader,joinLocalScores} from './local-scores.mjs';import {inspectChart} from './patterns.mjs';import {createLocalCalculator} from './difficulty-local.mjs';
function inside(root,target){const rel=path.relative(root,target);return rel!==''&&!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel)}
async function safeFile(root,target,max){
 const resolved=path.resolve(target);if(!inside(root,resolved))throw Error('Local path outside selected directory');
 const actual=await fs.realpath(resolved);if(!inside(root,actual))throw Error('Local file resolved outside selected directory');
 const st=await fs.lstat(resolved);if(st.isSymbolicLink()||!st.isFile()||st.size>max)throw Error('Unsupported or oversized local file');
 const fh=await fs.open(actual,'r');try{const current=await fh.stat();if(!current.isFile()||current.size>max)throw Error('Local file changed after check');const b=Buffer.alloc(current.size);let o=0;while(o<b.length){const r=await fh.read(b,o,b.length-o,o);if(!r.bytesRead)break;o+=r.bytesRead}return b.subarray(0,o)}finally{await fh.close()}
}
export async function collectLocalHistory(directory,{includeReplays=true,includePatterns=true,includeDifficulty=true,playerOverride=null}={}){
 const root=await fs.realpath(directory),cacheBuffer=await safeFile(root,path.join(root,'osu!.db'),128*1024*1024);
 if(playerOverride!==null&&(typeof playerOverride!=='string'||playerOverride.length>64||/[\x00-\x1f]/.test(playerOverride)))throw Error('Invalid local player name');
 const owner=playerOverride?.trim()||stablePlayer(cacheBuffer);if(!owner)throw Error('Cannot identify the active local profile. Choose your folder and enter your own local player name.');
 const profileKey=createHash('sha256').update(owner.toLowerCase(),'utf8').digest('hex');
 const cache=readOsuDb(cacheBuffer),db=await readScoresDb(await safeFile(root,path.join(root,'scores.db'),64*1024*1024),{owner}),records=[...db.records];
 let replayFiles=0,replayOwned=0,invalidReplays=0,otherReplays=0,replayBytes=0,truncated=false;
 if(includeReplays)for(const child of ['Data/r','Replays']){
  const dir=path.join(root,child);let entries;try{const real=await fs.realpath(dir);if(!inside(root,real))continue;entries=await fs.opendir(real)}catch{continue}
  for await(const ent of entries){if(!ent.isFile()||ent.isSymbolicLink()||!ent.name.toLowerCase().endsWith('.osr'))continue;
   if(++replayFiles>12000){truncated=true;break;}
   try{const b=await safeFile(root,path.join(dir,ent.name),20*1024*1024);replayBytes+=b.length;if(replayBytes>512*1024*1024){truncated=true;break;}const r=readReplayHeader(b,{owner});if(r){records.push(r);replayOwned++}else otherReplays++}catch{invalidReplays++}
  }if(truncated)break;
 }
 const joined=joinLocalScores(records,cache),charts=Object.create(null),owned=cache.maps.map(({folder,filename,hash,modRatings,...m})=>m),hashes=new Set(joined.scores.filter(s=>s.localMatched&&s.mapId).map(s=>s.chartHash));
 let chartBytes=0,chartMisses=0,estimatedCount=0,estimateSkipped=0;
 const calc=includeDifficulty?createLocalCalculator():null,calcStart=Date.now(),byHash=new Map();
 for(const score of joined.scores)if(score.chartHash&&score.localMatched){if(!byHash.has(score.chartHash))byHash.set(score.chartHash,[]);byHash.get(score.chartHash).push(score)}
 try{if(includePatterns){let songsRoot;try{songsRoot=await fs.realpath(path.join(root,'Songs'));if(!inside(root,songsRoot))throw Error('Songs outside root')}catch{songsRoot=null}for(const map of cache.maps){if(!hashes.has(map.hash?.toLowerCase())||!map.mapId)continue;if(Object.keys(charts).length>=5000){truncated=true;break;}
   try{
    if(!songsRoot||!map.filename?.toLowerCase().endsWith('.osu'))continue;
    const b=await safeFile(songsRoot,path.join(songsRoot,map.folder,map.filename),4*1024*1024);chartBytes+=b.length;if(chartBytes>256*1024*1024){truncated=true;break;}
    if(createHash('md5').update(b).digest('hex')!==map.hash.toLowerCase()){chartMisses++;continue}
    const chart=inspectChart(b.toString('utf8'));if(chart&&chart.mapId===map.mapId)charts[String(chart.mapId)]={...chart,hash:map.hash.toLowerCase()};else chartMisses++;
    // Independently computed offline estimates never replace the client's cached
    // rating or the API-confirmed PP imported by the user. Verified test samples
    // cover nomod stable scores; all other mods are left unestimated for now.
    if(calc&&Date.now()-calcStart<30000&&estimatedCount<1500){
     for(const score of (byHash.get(map.hash.toLowerCase())??[])){
      if(Date.now()-calcStart>=30000||estimatedCount>=1500)break;
      if(score.modFlags!==0||!score.completionVerified||!Number.isFinite(score.accuracy)){estimateSkipped++;continue}
      const q=await calc.calculate(b,{mode:map.mode,mods:0,score:{accuracy:score.accuracy,combo:score.combo,score:score.score,counts:score.hitStats}});
      if(q.ok){score.calculatedStars=q.stars;score.estimatedPP=q.pp;score.calculationSource=q.algorithm;estimatedCount++;}else estimateSkipped++;
     }
    }

   }catch{chartMisses++}
  }}}finally{if(calc)await calc.close()}
 return {...joined,maps:owned,charts,coverage:{profileKey,totalSavedRecords:db.total,ownerDbRecords:db.records.length,otherPlayerRecords:db.other,invalidDbRecords:db.invalid,replayFiles,replayOwned,otherReplays,invalidReplays,duplicates:joined.duplicates,uniqueScores:joined.scores.length,exactMatches:joined.scores.filter(s=>s.localMatched).length,unmatched:joined.unmatched,comparable:joined.scores.filter(s=>s.comparable).length,chartMatches:Object.keys(charts).length,chartMisses,estimatedCount,estimateSkipped,truncated,source:'local saved score database and replay headers; failures not guaranteed to be recorded'}};
}
