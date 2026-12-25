const b=document.getElementById('updateButton');
let state='unconfigured',busy=false;
function render(result){
 state=result.status;b.dataset.state=state;
 b.textContent=state==='available'?'Update available':state==='current'?'Up to date':'Check updates';
 b.title=state==='available'?'Open official release '+result.latest:state==='unconfigured'?'Updates will be available when the official repository is configured.':state==='unavailable'?'Could not check for updates. Try again later.':state==='no-release'?'No public release published yet.':'Version '+result.version;
 b.setAttribute('aria-label',b.title);b.disabled=false;
}
async function request(path){
 const r=await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
 if(!r.ok)throw Error('Update service unavailable');
 return await r.json();
}
async function check(manual=false){
 if(busy)return;busy=true;b.disabled=true;b.textContent='Checking...';
 try {render(await request('/api/update-check'));if(manual){const n=document.getElementById('notice');n.textContent=b.title;n.hidden=false;n.className='';}}
 catch{render({status:'unavailable'});}
 finally{busy=false;}
}
b.addEventListener('click',async()=>{if(state==='available'){try{await request('/api/update-open')}catch{check(true)}}else check(true)});
check();setInterval(()=>check(),60*60*1000);
