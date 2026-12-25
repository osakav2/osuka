import {app,BrowserWindow,protocol,shell,session,Menu,dialog} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import {createReleaseChecker} from './updates.mjs';
import {fileURLToPath} from 'node:url';
import {inspectChart} from './src/patterns.mjs';
import {readOsuDb} from './src/osu-db.mjs';
import {collectLocalHistory} from './src/local-history.mjs';
import {createLocalCalculator} from './src/difficulty-local.mjs';

const dirname=path.dirname(fileURLToPath(import.meta.url));
const packageInfo=JSON.parse(await fs.readFile(path.join(dirname,'package.json'),'utf8'));
const releaseChecker=createReleaseChecker(packageInfo.releaseRepository,packageInfo.version);
const smoke=process.argv.includes('--smoke');
// Public rights/service review is unresolved. This separate candidate deliberately does not call osu! online services.

if(smoke) app.setPath('userData',await fs.mkdtemp(path.join(os.tmpdir(),'osuka-smoke-')));
else {const localPath=path.join(app.getPath('appData'),'Osuka-Local-Lab');await fs.mkdir(localPath,{recursive:true});app.setPath('userData',localPath);}
protocol.registerSchemesAsPrivileged([{scheme:'osuka',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true}}]);
const origin='osuka://app';
let win=null;
app.setName('Osuka Local Lab');
if(process.platform==='win32') app.setAppUserModelId('Osuka.LocalLab');
const lock=app.requestSingleInstanceLock();
if(!lock)app.quit();
app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus()}});
const assets={
 '/':['index.html','text/html; charset=utf-8'],
 '/style.css':['style.css','text/css; charset=utf-8'],
 '/app.mjs':['app.mjs','text/javascript; charset=utf-8'],
 '/local-merge.mjs':['local-merge.mjs','text/javascript; charset=utf-8'],
 '/release-ui.mjs':['release-ui.mjs','text/javascript; charset=utf-8'],
 '/analysis.mjs':['analysis.mjs','text/javascript; charset=utf-8'],
 '/recommendations.mjs':['recommendations.mjs','text/javascript; charset=utf-8'],
 '/calibration.mjs':['calibration.mjs','text/javascript; charset=utf-8'],
 '/trajectory.mjs':['trajectory.mjs','text/javascript; charset=utf-8'],
 '/icon.svg':['icon.svg','image/svg+xml'],
 '/catalog.json':['catalog.json','application/json; charset=utf-8']
};
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json;charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const csp="frame-ancestors 'none'; default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'self'";
let scanState={active:false,visited:0,matches:0};
let libraryInFlight=false,localHistoryFolder=null,localHistoryPlayer=null,lastLocalStamp=null,localSourceLoaded=false;
async function limitedBody(request){
 if(!/^application\/json(?:[;\s]|$)/i.test(request.headers.get('content-type')||''))throw Object.assign(Error('JSON required.'),{status:415});
 if(Number(request.headers.get('content-length')||0)>10000)throw Object.assign(Error('Request too large.'),{status:413});
 const reader=request.body?.getReader(),chunks=[];let total=0;
 if(reader){try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>10000){await reader.cancel();throw Object.assign(Error('Request too large.'),{status:413})}chunks.push(value)}}finally{reader.releaseLock()}}
 const raw=Buffer.concat(chunks).toString('utf8');let data;
 try{data=JSON.parse(raw)}catch{throw Object.assign(Error('Invalid JSON.'),{status:400})}
 if(!data||typeof data!=='object'||Array.isArray(data))throw Object.assign(Error('Invalid request.'),{status:400});
 return data;
}
async function boundedFile(file,max){
 const st=await fs.lstat(file);if(!st.isFile()||st.isSymbolicLink()||st.size>max)throw Error('Not a supported file or file too large.');
 const handle=await fs.open(file,'r');try{const current=await handle.stat();if(!current.isFile()||current.size>max)throw Error('File too large.');const buffer=Buffer.alloc(current.size);let offset=0;while(offset<buffer.length){const {bytesRead}=await handle.read(buffer,offset,buffer.length-offset,offset);if(!bytesRead)break;offset+=bytesRead;}return buffer.subarray(0,offset)}finally{await handle.close()}
}

async function stablePath(){
 if(!process.env.LOCALAPPDATA)return null;
 const candidate=path.join(process.env.LOCALAPPDATA, 'osu!', 'Songs');
 try{if((await fs.stat(candidate)).isDirectory())return candidate}catch{}
 return null;
}
async function scanCharts(auto=false){
 let base=auto?await stablePath():null;
 if(!base){const choice=await dialog.showOpenDialog(win,{title:'Choose the Songs folder itself (not an individual song)',defaultPath:await stablePath()||undefined,properties:['openDirectory']});if(choice.canceled||!choice.filePaths?.[0])return {cancelled:true};base=choice.filePaths[0];}
 // If the chooser points at a song under the standard Songs directory, use the parent library.
 const known=await stablePath();if(known&&path.resolve(base).toLowerCase().startsWith(path.resolve(known).toLowerCase()+path.sep))base=known;
 let maps=[],dbError=null;try{const file=path.join(path.dirname(base),'osu!.db');const parsed=readOsuDb(await boundedFile(file,128*1024*1024));maps=parsed.maps.map(({folder,filename,hash,...m})=>m)}catch(e){dbError=e.message;}
 const queue=[{dir:base,depth:0}], charts=[];let visited=0,truncated=false,dirs=0,allEntries=0,bytes=0;scanState={active:true,visited:0,matches:0};
 while(queue.length){if(++dirs>15000){truncated=true;break;}const {dir,depth}=queue.pop();let entries;try{entries=await fs.readdir(dir,{withFileTypes:true})}catch{continue}
 for(const ent of entries){if(++allEntries>150000){truncated=true;break;}if(ent.isSymbolicLink())continue;const full=path.join(dir,ent.name);if(ent.isDirectory()&&depth<3){queue.push({dir:full,depth:depth+1});continue}
 if(!ent.isFile()||!ent.name.toLowerCase().endsWith('.osu'))continue;
 if(++visited>12000){truncated=true;break;} if(visited%20===0)scanState={active:true,visited,matches:charts.length};
 try{const st=await fs.lstat(full);if(!st.isFile()||st.isSymbolicLink()||st.size>4*1024*1024)continue;if((bytes+=st.size)>512*1024*1024){truncated=true;break;}const x=inspectChart((await boundedFile(full,4*1024*1024)).toString('utf8'));if(x)charts.push(x)}catch{}
 }if(truncated)break}
 scanState={active:false,visited,matches:charts.length};return {charts,visited,truncated,maps,dbError,autoDetected:base===known};
}
async function handle(request){
 try{return await handleRequest(request)}catch(e){return json({error:e.status?e.message:'Could not complete the request.'},e.status||500)}
}
async function handleRequest(request){
 let url=new URL(request.url);if(url.protocol!=='osuka:'||url.host!=='app'||url.username||url.password)return new Response('Not found',{status:404});
 let data=null;
 if(url.pathname.startsWith('/api/')){
  if(request.method!=='POST')return json({error:'POST required'},405);
  const from=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
  if((from&&from!=='null'&&from!==origin)||site==='cross-site')return json({error:'Origin not allowed.'},403);
  data=await limitedBody(request);
 }
 if(url.pathname==='/api/update-check')return json(smoke?{version:packageInfo.version,status:'unconfigured'}:await releaseChecker.check());
 if(url.pathname==='/api/update-open'){const trusted=releaseChecker.getReleaseURL();if(!trusted||smoke)return json({error:'No verified update available.'},409);await shell.openExternal(trusted);return json({opened:true});}
 if(url.pathname==='/api/service-status')return json({onlineEnabled:false,reason:'This edition uses local data only.'});
 if(['/api/token','/api/remember','/api/restore','/api/sync-v2','/api/discover','/api/sync','/api/maps'].includes(url.pathname))return json({error:'Online osu! services paused pending policy review.'},403);
 if(url.pathname==='/api/local-config')return json({autoImport:!smoke&&process.argv.includes('--import-local')});
 if(url.pathname==='/api/migrate-existing-history'){
  if(smoke||!process.argv.includes('--import-local'))return json({cancelled:true});
  try{const b=await boundedFile(path.join(app.getPath('userData'),'private-history-migration.json'),12*1024*1024);const x=JSON.parse(b.toString('utf8'));if(!Array.isArray(x.plays)||x.plays.length>25000)return json({error:'Invalid local migration.'},422);return json({plays:x.plays});}catch{return json({cancelled:true})}
 }

 if(smoke&&url.pathname==='/api/local-history'){
  const date=new Date().toISOString();
  return json({scores:[{id:'local-smoke-1',mapId:7001,setId:8001,title:'Synthetic local matched score',mode:'mania',keys:4,stars:3.7,accuracy:.97,passed:true,comparable:true,kind:'local-history',localSource:'stable',chartHash:'a'.repeat(32),completionVerified:true,localMatched:true,date,mods:[]},{id:'local-smoke-2',mapId:null,title:'Unmatched saved beatmap',mode:'mania',keys:null,stars:null,accuracy:.9,passed:false,comparable:false,kind:'local-history',localSource:'stable',localMatched:false,date,mods:[]}],maps:[],charts:{},coverage:{uniqueScores:2,exactMatches:1,unmatched:1,comparable:1,chartMatches:0,duplicates:0,otherPlayerRecords:0}});
 }
 if(smoke && url.pathname.startsWith('/api/'))return json({cancelled:true});
 if(url.pathname==='/api/local-history'){
  if(libraryInFlight)return json({error:'A local library read is already running.'},409);libraryInFlight=true;
  try{
   if(!localSourceLoaded){localSourceLoaded=true;try{const cfg=JSON.parse((await boundedFile(path.join(app.getPath('userData'),'local-source.json'),8192)).toString('utf8'));if(typeof cfg.folder==='string'&&path.isAbsolute(cfg.folder)&&cfg.folder.length<=4096){localHistoryFolder=cfg.folder;localHistoryPlayer=typeof cfg.player==='string'&&cfg.player.length<=64?cfg.player:null;}}catch{}}
   let base=localHistoryFolder,player=localHistoryPlayer;const known=await stablePath();if(!base&&known)base=path.dirname(known);
   if(data.choose===true||(!base&&data.automatic!==true)){const choice=await dialog.showOpenDialog(win,{title:'Choose the osu!stable installation folder containing scores.db and osu!.db',defaultPath:base||undefined,properties:['openDirectory']});if(choice.canceled||!choice.filePaths?.[0])return json({cancelled:true});base=choice.filePaths[0];if(path.basename(base).toLowerCase()==='songs')base=path.dirname(base);player=typeof data.player==='string'&&data.player.trim()&&data.player.length<=64?data.player.trim():null;}
   if(!base)return json({cancelled:true});
   const stats=[];for(const relative of ['scores.db','osu!.db','Data/r','Replays']){try{const st=await fs.stat(path.join(base,relative));stats.push(relative+':'+st.mtimeMs+':'+st.size)}catch{stats.push(relative+':absent')}}
   const stamp=base+'|'+(player||'')+'|'+stats.join('|');if(data.automatic===true&&stamp===lastLocalStamp)return json({unchanged:true});
   const result=await collectLocalHistory(base,{includeReplays:true,includePatterns:true,playerOverride:player});if(typeof data.expectedProfileKey==='string'&&/^[a-f0-9]{64}$/.test(data.expectedProfileKey)&&data.expectedProfileKey!==result.coverage.profileKey)return json({error:'Different local player detected; existing history unchanged.'},409);localHistoryFolder=base;localHistoryPlayer=player;lastLocalStamp=stamp;
   if(data.choose===true){const target=path.join(app.getPath('userData'),'local-source.json'),temp=target+'.'+randomUUID()+'.tmp';try{await fs.writeFile(temp,JSON.stringify({folder:base,player}),{flag:'wx',mode:0o600});await fs.rename(temp,target)}finally{await fs.unlink(temp).catch(()=>{})}}
   return json({scores:result.scores,maps:result.maps,charts:result.charts,coverage:result.coverage});
  }catch{return json({error:'Could not read the selected osu!stable files. Check that scores.db and osu!.db exist; the game files were not modified.'},422)}finally{libraryInFlight=false;}
 }
 if(url.pathname==='/api/scan-progress')return json(scanState);
 if(url.pathname==='/api/import-library'){
 if(request.method!=='POST')return json({error:'POST required'},405);
 if(libraryInFlight)return json({error:'A library read is already running.'},409);libraryInFlight=true;
 try{let base=await stablePath();const input=data;if(!base&&input.automatic)return json({cancelled:true});if(!base){const choice=await dialog.showOpenDialog(win,{title:'Choose your osu! Songs folder',properties:['openDirectory']});if(choice.canceled||!choice.filePaths?.[0])return json({cancelled:true});base=choice.filePaths[0];}
 const file=path.join(path.dirname(base),'osu!.db');const parsed=readOsuDb(await boundedFile(file,128*1024*1024));const maps=parsed.maps.map(({folder,filename,hash,...m})=>m);return json({maps,count:parsed.count,version:parsed.version});}catch(e){return json({error:'Could not read the stable map cache. Select Songs itself or use ranked discovery.'},422)}finally{libraryInFlight=false;}
 }
 if(url.pathname==='/api/scan-charts'){
 if(request.method!=='POST')return json({error:'POST required'},405);
 if(libraryInFlight)return json({error:'A library read is already running.'},409);libraryInFlight=true;try{return json(await scanCharts(data.auto===true))}catch{return json({error:'Cannot index the chosen folder.'},500);}finally{scanState.active=false;libraryInFlight=false;}
 }
 if(url.pathname.startsWith('/api/'))return json({error:'Not found.'},404);
 const asset=assets[url.pathname];if(!asset||request.method!=='GET')return new Response('Not found',{status:404});
 return new Response(await fs.readFile(path.join(dirname,'src',asset[0])),{headers:{'content-type':asset[1],'content-security-policy':csp,'x-content-type-options':'nosniff'}});
}
async function createWindow(){
 win=new BrowserWindow({title:'Osuka · Training Lab',width:1280,height:840,minWidth:750,minHeight:520,backgroundColor:'#101119',icon:path.join(dirname,'src','icon.png'),show:false,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,backgroundThrottling:false}});
 Menu.setApplicationMenu(null);
 const openTrusted=url=>{try{const target=new URL(url);if(target.protocol==='https:'&&target.host==='osu.ppy.sh'&&!target.username&&!target.password)shell.openExternal(target.href).catch(()=>{})}catch{}};
 win.webContents.setWindowOpenHandler(({url})=>{openTrusted(url);return {action:'deny'}});
 win.webContents.on('will-navigate',(e,details)=>{e.preventDefault();openTrusted(typeof details==='string'?details:details?.url??e.url)});
 win.webContents.on('will-frame-navigate',(e,details)=>{if((details?.isMainFrame??e.isMainFrame)!==true)e.preventDefault()});
 win.webContents.on('will-redirect',e=>e.preventDefault());
 win.webContents.on('will-attach-webview',e=>e.preventDefault());
 win.once('ready-to-show',()=>{if(!smoke)win.show()});win.on('closed',()=>{win=null});
 await win.loadURL(origin+'/');
}
app.whenReady().then(async()=>{
 session.defaultSession.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
 session.defaultSession.setPermissionCheckHandler(()=>false);
 session.defaultSession.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*']},(_details,callback)=>callback({cancel:true}));
 protocol.handle('osuka',handle);
 await createWindow();
 // Optional smoke test for maintainers: no user data or network requests.
 if(smoke) {
  try {
   const empty=await win.webContents.executeJavaScript(`(async()=>{await new Promise(r=>setTimeout(r,500));const api=await fetch('/api/update-check',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}).then(r=>r.json());return {title:document.title,head:document.getElementById('pageName')?.textContent,hasCoach:document.body.textContent.includes('Progress & goals'),api,badMethod:(await fetch('/api/update-check')).status,badOpen:(await fetch('/api/update-open',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,badType:(await fetch('/api/update-check',{method:'POST',headers:{'content-type':'text/plain'},body:'{}'})).status,badJson:(await fetch('/api/update-check',{method:'POST',headers:{'content-type':'application/json'},body:'not-json'})).status,policy:(await fetch('/api/service-status',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}).then(r=>r.json())).onlineEnabled,blockedSync:(await fetch('/api/sync-v2',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,blockedToken:(await fetch('/api/token',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status}})()`);
   // Verify old Aimline export migration into an otherwise empty Osuka profile.
   const migration=await win.webContents.executeJavaScript(`(async()=>{const input=document.getElementById('import'),data=new DataTransfer(),backup={format:'aimline-v2',profile:{id:123456,username:'Migration fixture'},settings:{mode:'mania',keys:4,goal:5.2,qualityMania:96,minutes:300,user:'should-not-connect',auto:true},savedMaps:[1234],plays:[{id:'migration-fixture',mode:'mania',keys:4,mapId:1234,title:'Migration example',stars:3.4,accuracy:.97,passed:true,comparable:true,kind:'manual',date:new Date().toISOString()}]};data.items.add(new File([JSON.stringify(backup)],'aimline-synthetic-backup.json',{type:'application/json'}));input.files=data.files;input.dispatchEvent(new Event('change'));await new Promise(r=>setTimeout(r,250));const preferences=JSON.parse(localStorage.getItem('osuka:settings')||'{}'),scores=JSON.parse(localStorage.getItem('osuka:plays')||'[]'),bookmarks=JSON.parse(localStorage.getItem('osuka:bookmarks')||'[]');return preferences.mode==='mania'&&preferences.keys===4&&preferences.goal===5.2&&preferences.qualityMania===96&&preferences.user===''&&scores.length===1&&bookmarks[0]===1234})()`);
   // Synthetic player only, no reads of the existing user profile.
   await win.webContents.executeJavaScript(`(()=>{localStorage.clear();const now=Date.now();const plays=Array.from({length:60},(_,i)=>({id:'smoke:'+i,mapId:8000000+i,setId:9000000+i,title:i===0?'<img src=x onerror=window.bad=1>':'Demo maze '+i,artist:'Test artist',version:'4K',mode:'mania',keys:4,stars:3.1+Math.floor(i/10)*.15+(i%10)*.005,accuracy:.97,passed:true,comparable:true,kind:'recent',mods:[],date:new Date(now-(60-i)*3*3600000).toISOString(),length:130,bpm:170,density:10}));localStorage.setItem('osuka:plays',JSON.stringify(plays));localStorage.setItem('osuka:settings',JSON.stringify({mode:'mania',keys:4,goal:5,qualityOsu:90,qualityMania:95,minutes:210,user:'',auto:false}));return true})()`);
   await win.loadURL(origin+'/');
   const result=await win.webContents.executeJavaScript(`(async()=>{const wait=ms=>new Promise(r=>setTimeout(r,ms));await wait(600);let views={};for(const key of ['discover','skills','goal','history','settings','overview']) {document.querySelector('button[data-view="'+key+'"]')?.click();await wait(40);views[key]={heading:document.getElementById('pageName')?.textContent,content:document.getElementById('content')?.innerText.length,overflow:document.documentElement.scrollWidth>innerWidth};if(key==='goal')views[key].checkpoints=document.querySelectorAll('.checkpoint-item').length;if(key==='history')views[key].escaped=typeof window.bad==='undefined'&&!document.querySelector('img[src="x"]');}
   document.querySelector('button[data-mode="osu"]')?.click();await wait(40);const standard=document.getElementById('keys').hidden;document.querySelector('button[data-mode="mania"]')?.click();await wait(40);const mania=!document.getElementById('keys').hidden;document.getElementById('keys').value='7';document.getElementById('keys').dispatchEvent(new Event('change'));await wait(40);const keys=document.getElementById('keys').value;document.getElementById('keys').value='4';document.getElementById('keys').dispatchEvent(new Event('change'));
   document.querySelector('button[data-view="history"]')?.click();const before=JSON.parse(localStorage.getItem('osuka:plays')).length;document.querySelector('[data-action="log"]')?.click();const form=document.getElementById('manual');form.elements.title.value='Smoke manual score';form.elements.mapId.value='99999999';form.elements.stars.value='3.7';form.elements.acc.value='97';form.elements.passed.value='true';form.elements.keys.value='4';form.requestSubmit();await wait(50);const after=JSON.parse(localStorage.getItem('osuka:plays')).length;
   const input=document.getElementById('import'),data=new DataTransfer(),imported={id:'import-test',mode:'mania',keys:4,mapId:'1" onclick="window.bad=2',title:'<img src=x onerror=window.bad=2>',stars:3.72,accuracy:.97,passed:true,comparable:true,kind:'manual',date:new Date().toISOString()};
   data.items.add(new File([JSON.stringify([imported,imported,{...imported,id:'bad-date',date:'bad-date'}])],'synthetic.json',{type:'application/json'}));input.files=data.files;input.dispatchEvent(new Event('change'));await wait(250);
   const afterImport=JSON.parse(localStorage.getItem('osuka:plays')).length,importEscaped=typeof window.bad==='undefined'&&!document.querySelector('img[src="x"]');
   document.querySelector('[data-action="localImport"]').click();await wait(300);const localCount=JSON.parse(localStorage.getItem('osuka:plays')).length,localCoverage=JSON.parse(localStorage.getItem('osuka:localCoverage')||'{}');
   document.querySelector('[data-action="localImport"]').click();await wait(300);const localAgain=JSON.parse(localStorage.getItem('osuka:plays')).length;const localImport=localCount===afterImport+2&&localAgain===localCount&&localCoverage.uniqueScores===2;

   const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(String(k).startsWith('osuka:'))throw new DOMException('Synthetic quota','QuotaExceededError');return original.call(this,k,v)};document.querySelector('button[data-mode="osu"]').click();await wait(40);const warned=!document.getElementById('storageWarning').hidden;Storage.prototype.setItem=original;document.querySelector('button[data-mode="mania"]').click();await wait(40);const recovered=document.getElementById('storageWarning').hidden;
   document.querySelector('button[data-view="goal"]')?.click();return {views,modeSwitch:standard&&mania,keySwitch:keys==='7',manual:after===before+1,import:afterImport===after+1&&importEscaped,storageWarning:warned&&recovered,localImport,historyCount:localCount,update:document.getElementById('updateButton').textContent}})()`);
   // Let Chromium paint the selected view before capturing. Resize forces a
   // compositor update even when the smoke window stays hidden.
   await win.webContents.executeJavaScript("document.querySelector('button[data-view=goal]').click();document.querySelector('.checkpoint-card')?.scrollIntoView()");
   win.setSize(1281,840);await new Promise(r=>setTimeout(r,500));
   const screenshot=await win.webContents.capturePage();await fs.writeFile(path.join(app.getPath('userData'),'goal.png'),screenshot.toPNG());
   await win.webContents.executeJavaScript("document.querySelector('button[data-view=overview]').click();window.scrollTo(0,0)");
   win.setSize(1280,840);await new Promise(r=>setTimeout(r,500));
   const overview=await win.webContents.capturePage();await fs.writeFile(path.join(app.getPath('userData'),'overview.png'),overview.toPNG());

   win.setSize(750,620);
   await new Promise(r=>setTimeout(r,250));
   const narrow=await win.webContents.executeJavaScript(`(async()=>{const results={};for(const key of ['overview','discover','skills','goal','history','settings']){document.querySelector('button[data-view="'+key+'"]').click();await new Promise(r=>setTimeout(r,30));results[key]={width:innerWidth,scroll:document.documentElement.scrollWidth};}return results})()`);
   // Verify the exact packaged WASM worker is functional, using a synthetic chart.
   const calc=createLocalCalculator();let difficultyEngine=false;
   try{const demo=Buffer.from('osu file format v14\n[General]\nMode:3\n[Difficulty]\nCircleSize:4\nOverallDifficulty:6\nHPDrainRate:5\nSliderMultiplier:1.4\nSliderTickRate:1\n[TimingPoints]\n0,500,4,2,1,100,1,0\n[HitObjects]\n'+Array.from({length:50},(_,i)=>(64+i%4*128)+',192,'+(1000+i*125)+',1,0,0:0:0:0:').join('\n'));const d=await calc.calculate(demo,{mode:'mania'});difficultyEngine=d.ok&&d.stars>0;}finally{await calc.close()}
   const ok=difficultyEngine&&migration&&empty.hasCoach&&empty.head==='Overview'&&empty.api.status==='unconfigured'&&empty.badMethod===405&&empty.badOpen===409&&empty.badType===415&&empty.badJson===400&&empty.policy===false&&empty.blockedSync===403&&empty.blockedToken===403&&Object.values(result.views).every(v=>v.content>40&&!v.overflow)&&result.views.goal.checkpoints===11&&result.views.history.escaped&&result.modeSwitch&&result.keySwitch&&result.manual&&result.import&&result.storageWarning&&result.localImport&&Object.values(narrow).every(v=>v.scroll<=v.width);
   await fs.writeFile(path.join(app.getPath('userData'),'smoke-result.json'),JSON.stringify({ok,difficultyEngine,migration,empty,...result,narrow},null,2));
   app.exit(ok?0:2);
  }catch(e){await fs.writeFile(path.join(app.getPath('userData'),'smoke-result.json'),JSON.stringify({ok:false,error:String(e)}));app.exit(2);}
 }
});
app.on('window-all-closed',()=>app.quit());
