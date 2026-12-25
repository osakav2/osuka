import {Worker} from 'node:worker_threads';
export function createLocalCalculator({timeoutMs=2500}={}){
 let worker=null,seq=0,busy=false;
 function start(){if(!worker){worker=new Worker(new URL('./difficulty-worker.mjs',import.meta.url),{execArgv:[],resourceLimits:{maxOldGenerationSizeMb:128,maxYoungGenerationSizeMb:32,stackSizeMb:8}})}return worker}
 async function close(){const old=worker;worker=null;if(old)try{await old.terminate()}catch{}}
 async function calculate(bytes,{mode,mods=0,score=null}={}){
  if(busy)throw Error('Difficulty calculator is busy');
  if(!['osu','mania'].includes(mode)||!bytes||bytes.byteLength>4*1024*1024)return {ok:false,error:'Invalid map input'};
  busy=true;const w=start(),id=++seq,copy=Uint8Array.from(bytes);
  try{
   return await new Promise(resolve=>{let done=false;const finish=v=>{if(done)return;done=true;clearTimeout(timer);w.off('message',onMessage);w.off('error',onError);w.off('exit',onExit);resolve(v)};
    const onMessage=v=>{if(v?.id===id)finish(v)};
    const onError=()=>{worker=null;finish({ok:false,error:'Calculation worker failed'});w.terminate().catch(()=>{})};
    const onExit=()=>{if(worker===w)worker=null;finish({ok:false,error:'Calculation worker exited'})};
    const timer=setTimeout(()=>{if(worker===w)worker=null;finish({ok:false,error:'Calculation timed out'});w.terminate().catch(()=>{})},timeoutMs);
    w.on('message',onMessage);w.once('error',onError);w.once('exit',onExit);w.postMessage({id,bytes:copy,mode,mods,score},[copy.buffer]);
   });
  }finally{busy=false}
 }
 return {calculate,close};
}
