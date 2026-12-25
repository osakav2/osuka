// Offline, read-only osu!stable score and replay header parser.
// Format references: https://github.com/ppy/osu/wiki/Legacy-database-file-structure
// and https://osu.ppy.sh/wiki/en/Client/File_formats/osr_(file_format).
// No playback automation, memory hooks, network calls, audio or raw replay output.
import {readOsuDb} from './osu-db.mjs';
import {createHash} from 'node:crypto';
const ticksEpoch=621355968000000000n,hashRE=/^[a-f0-9]{32}$/i;
const modNames=[[1,'NF'],[2,'EZ'],[4,'TD'],[8,'HD'],[16,'HR'],[32,'SD'],[64,'DT'],[128,'RX'],[256,'HT'],[512,'NC'],[1024,'FL'],[2048,'AT'],[4096,'SO'],[8192,'AP'],[16384,'PF'],[32768,'4K'],[65536,'5K'],[131072,'6K'],[262144,'7K'],[524288,'8K'],[1048576,'FI'],[2097152,'RD'],[4194304,'CN'],[8388608,'TP'],[16777216,'9K'],[33554432,'CO'],[67108864,'1K'],[134217728,'3K'],[268435456,'2K'],[536870912,'V2'],[1073741824,'MR']];
class Reader{
 constructor(b,max){if(!Buffer.isBuffer(b)||b.length>max)throw Error('Unsupported or oversized local file');this.b=b;this.p=0}
 check(n){if(!Number.isSafeInteger(n)||n<0||this.p+n>this.b.length)throw Error('Truncated or malformed local file')}
 skip(n){this.check(n);this.p+=n}
 u8(){this.check(1);return this.b[this.p++]}
 u16(){this.check(2);let v=this.b.readUInt16LE(this.p);this.p+=2;return v}
 i32(){this.check(4);let v=this.b.readInt32LE(this.p);this.p+=4;return v}
 u32(){this.check(4);let v=this.b.readUInt32LE(this.p);this.p+=4;return v}
 i64(){this.check(8);let v=this.b.readBigInt64LE(this.p);this.p+=8;return v}
 str(max=4096){const marker=this.u8();if(marker===0)return '';if(marker!==11)throw Error('Invalid local string marker');let n=0;for(let i=0;i<5;i++){const c=this.u8();n+=(c&127)*2**(7*i);if(!(c&128)){if(n>max)throw Error('Local string exceeds limit');this.check(n);const s=this.b.toString('utf8',this.p,this.p+n);this.p+=n;return s}}throw Error('Invalid string length')}
 count(max){const c=this.i32();if(c<0||c>max)throw Error('Invalid local record count');return c}
}
function validHash(s){return hashRE.test(s)?s.toLowerCase():null}
function validDate(ticks){const ms=(ticks-ticksEpoch)/10000n;if(ms<1167609600000n||ms>BigInt(Date.now()+86400000))return null;return new Date(Number(ms)).toISOString()}
const sameName=(a,b)=>a&&b&&a.trim().toLowerCase()===b.trim().toLowerCase();
export function stablePlayer(cache){const r=new Reader(cache,128*1024*1024);r.skip(4+4+1+8);return r.str(1024).trim()}
function header(r,{db=false}={}){
 const mode=r.u8();if(mode>3)throw Error('Unknown score mode');
 const version=r.i32();if(version<20070000||version>20400000)throw Error('Unknown score version');
 const mapHash=validHash(r.str(128)),player=r.str(1024),replayHash=validHash(r.str(128));
 const n300=r.u16(),n100=r.u16(),n50=r.u16(),geki=r.u16(),katu=r.u16(),miss=r.u16(),score=r.u32(),combo=r.u16(),perfect=r.u8()===1,flags=r.u32();
 r.str(262144);const date=validDate(r.i64()),compressed=r.i32();
 if(db){if(compressed!==-1)throw Error('Unrecognized score database record format')}
 else {if(compressed<0||compressed>16*1024*1024)throw Error('Unsupported replay payload length');r.skip(compressed)}
 const online=r.i64();if(flags&8388608)r.skip(8);
 return {mode,version,mapHash,player,replayHash,counts:{n300,n100,n50,geki,katu,miss},score,combo,perfect,flags,date,onlineId:online>0n&&online<=BigInt(Number.MAX_SAFE_INTEGER)?String(online):null};
}
export function readScoresDb(buffer,{owner}={}){
 const r=new Reader(buffer,64*1024*1024),version=r.i32();if(version<20140609||version>20400000)throw Error('Unsupported scores.db version');
 const groups=r.count(100000),records=[];let total=0,other=0,invalid=0;
 for(let i=0;i<groups;i++){const outer=validHash(r.str(128)),count=r.count(100000);if(total+count>250000)throw Error('Too many local scores');
  for(let j=0;j<count;j++){let v=header(r,{db:true});total++;if(!sameName(v.player,owner)){other++;continue}if(!outer||v.mapHash!==outer||!v.replayHash||!v.date){invalid++;continue}delete v.player;records.push(v)}
 }
 if(r.p!==r.b.length)throw Error('Unexpected trailing score database data');
 return {version,groups,total,other,invalid,records};
}
export function readReplayHeader(buffer,{owner}={}){
 const r=new Reader(buffer,20*1024*1024),v=header(r,{db:false});
 if(r.p!==r.b.length)throw Error('Unexpected trailing replay data');
 if(!sameName(v.player,owner)||!v.mapHash||!v.replayHash||!v.date)return null;delete v.player;return v;
}
export function stableAccuracy(mode,counts,flags=0){
 const {n300,n100,n50,geki,katu,miss}=counts;
 if(![n300,n100,n50,geki,katu,miss].every(n=>Number.isSafeInteger(n)&&n>=0))return null;
 const mania=mode===3;if(!mania&&mode!==0)return null;
 const n=n300+n100+n50+miss+(mania?geki+katu:0);if(!n)return null;
 const peak=mania&&(flags&536870912)?305:300;
 const weighted=n300*300+n100*100+n50*50+(mania?geki*peak+katu*200:0);
 return weighted/(peak*n);
}
export function joinLocalScores(records,cache){
 const maps=new Map(cache.maps.filter(m=>validHash(m.hash)).map(m=>[m.hash.toLowerCase(),m]));
 const scores=[],seen=new Set();let unmatched=0,unsupported=0,duplicates=0,incomplete=0,unrated=0;
 for(const r of records){if(!r||!r.replayHash||seen.has(r.replayHash)){duplicates++;continue}seen.add(r.replayHash);
  if(![0,3].includes(r.mode)){unsupported++;continue}
  const map=maps.get(r.mapHash),accuracy=stableAccuracy(r.mode,r.counts,r.flags);
  if(accuracy===null){unsupported++;continue}
  const identity=createHash('sha256').update(r.replayHash).digest('hex').slice(0,32);
  if(!map||map.mode!==(r.mode===3?'mania':'osu')){unmatched++;const c=r.counts;scores.push({id:'local:'+identity,mapId:null,setId:null,title:'Unmatched saved beatmap',artist:'',version:'Exact chart unavailable',date:r.date,mode:r.mode===3?'mania':'osu',keys:null,stars:null,baseStars:null,accuracy,passed:false,comparable:false,kind:'local-history',score:r.score,combo:r.combo,misses:c.miss,mods:modNames.filter(([b])=>(r.flags&b)!==0).map(([,name])=>name),hitStats:{great:c.n300,perfect:c.geki,good:c.katu,ok:c.n100,meh:c.n50,miss:c.miss},modFlags:r.flags,localSource:'stable',chartHash:r.mapHash,completionVerified:false,localMatched:false});continue}
  const {n300,n100,n50,geki,katu,miss}=r.counts,judged=n300+n100+n50+miss+(r.mode===3?geki+katu:0);
  // Only completed maps with matching judgement count can prove a pass. Saved
  // local records are not a complete attempt log (failed/abandoned plays can be absent).
  const complete=Number.isSafeInteger(map.objectCount)&&judged===map.objectCount;
  if(!complete)incomplete++;
  const mods=modNames.filter(([b])=>(r.flags&b)!==0).map(([,name])=>name);
  const knownFlags=modNames.reduce((n,[b])=>(n|b)>>>0,0),unknown=(r.flags&~knownFlags)!==0;
  let exact=map.modRatings?.[String(r.flags)];if(!Number.isFinite(exact)&&r.flags===0)exact=map.stars;
  if(!Number.isFinite(exact))unrated++;
  const comparable=complete&&!unknown&&r.flags===0&&Number.isFinite(exact); // conservative: no modded or incomplete scores inflate base training level
  scores.push({id:'local:'+identity,mapId:map.mapId,setId:map.setId,title:map.title,artist:map.artist,version:map.version,date:r.date,mode:map.mode,keys:map.keys,stars:Number.isFinite(exact)?exact:null,baseStars:map.stars,accuracy,passed:complete,comparable,kind:'local-history',score:r.score,combo:r.combo,misses:miss,mods,ar:map.ar,od:map.od,bpm:map.bpm,density:map.density,length:map.length,hitStats:{great:n300,perfect:geki,good:katu,ok:n100,meh:n50,miss},modFlags:r.flags,localSource:'stable',chartHash:r.mapHash,completionVerified:complete,localMatched:true});
 }
 return {scores,unmatched,unsupported,duplicates,incomplete,unrated};
}
export function scanLocalBuffers(db,cacheBuffer,replayBuffers=[]){
 const owner=stablePlayer(cacheBuffer);if(!owner)throw Error('The active local osu! profile could not be identified. No other player records imported.');
 const cache=readOsuDb(cacheBuffer),parsed=readScoresDb(db,{owner});let replays=0,replayInvalid=0;const extra=[];
 for(const blob of replayBuffers){try{const r=readReplayHeader(blob,{owner});if(r){replays++;extra.push(r)}}catch{replayInvalid++}}
 return {...joinLocalScores([...parsed.records,...extra],cache),dbRecords:parsed.records.length,dbTotal:parsed.total,dbInvalid:parsed.invalid,otherPlayerRecords:parsed.other,matchingReplays:replays,invalidReplays:replayInvalid,mapCacheCount:cache.maps.length};
}
