// Only the maintainer-configured repository can be queried or opened.
export const validRepository = value => typeof value === 'string' && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9_.-]{1,100}$/.test(value) && !value.endsWith('/.') && !value.endsWith('/..');
export const parseVersion = value => {
 const m = typeof value === 'string' && /^v?(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/.exec(value);
 return m ? m.slice(1).map(Number) : null;
};
export function newerVersion(latest,current) {
 const a=parseVersion(latest),b=parseVersion(current); if(!a||!b)return false;
 for(let i=0;i<3;i++){if(a[i]!==b[i])return a[i]>b[i]}
 return false;
}
export function releaseURL(repo,tag) {
 if(!validRepository(repo)||!parseVersion(tag))return null;
 return 'https://github.com/'+repo+'/releases/tag/'+encodeURIComponent(tag);
}
export function createReleaseChecker(repo,version,fetcher=globalThis.fetch,now=Date.now) {
 let cached=null,lastCheck=0,pending=null;
 const initial={version,status:'unconfigured'};
 async function check() {
  if(!validRepository(repo)) return initial;
  if(pending)return pending;
  if(cached && now()-lastCheck<15*60*1000)return cached;
  pending=(async()=>{
   let result={version,status:'unavailable'};
   try{
    const response=await fetcher('https://api.github.com/repos/'+repo+'/releases/latest',{headers:{Accept:'application/vnd.github+json','User-Agent':'Osuka/'+version},redirect:'error',signal:AbortSignal.timeout(10000)});
    if(response.ok){
     const reader=response.body.getReader(), chunks=[];let total=0;
     try {while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>512*1024){await reader.cancel();throw Error('Release response too large');}chunks.push(value);}}
     finally{reader.releaseLock()}
     const data=JSON.parse(Buffer.concat(chunks).toString('utf8')),tag=data.tag_name;
     if(!data.draft&&!data.prerelease&&parseVersion(tag)) result=newerVersion(tag,version)?{version,status:'available',latest:tag}:{version,status:'current'};
    } else if(response.status===404){result={version,status:'no-release'};}
   }catch{}
   lastCheck=now();cached=result;return result;
  })();
  try{return await pending}finally{pending=null}
 }
 return {check, getReleaseURL:()=>cached?.status==='available'?releaseURL(repo,cached.latest):null};
}
