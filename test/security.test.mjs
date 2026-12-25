import test from 'node:test';
import assert from 'node:assert/strict';
import {readOsuDb} from '../src/osu-db.mjs';
import {inspectChart} from '../src/patterns.mjs';
import fs from 'node:fs';
test('corrupt/truncated osu database rejected',()=>{
 for(const b of [Buffer.alloc(0),Buffer.alloc(128),Buffer.from([1,2,3,4,0,0,0,0])])assert.throws(()=>readOsuDb(b));
 const v=Buffer.alloc(32);v.writeInt32LE(20261217,0);v[17]=0;v.writeInt32LE(250001,18);assert.throws(()=>readOsuDb(v));
});
test('malformed chart and prototype-like sections rejected safely; valid charts parsed',()=>{
 assert.equal(inspectChart(''),null);assert.equal(inspectChart(null),null);
 assert.equal(inspectChart('[__proto__]\nfoo\n[Metadata]\nBeatmapID:1\n[HitObjects]'),null);
 const prefix='[General]\nMode:3\n[Metadata]\nBeatmapID:123\nTitle:Demo\n[Difficulty]\nCircleSize:4\n[HitObjects]\n';
 const lines=Array.from({length:12},(_,i)=>'128,192,'+(100+i*100)+',1,0').join('\n');
 const result=inspectChart(prefix+lines+'\n-999,0,199,1,0');assert.equal(result.count,12);assert.equal(result.keys,4);assert.ok(result.patterns.jack>0);
});

test('random small osu databases fail without catastrophic allocation',()=>{
 let seed=12345678;
 for(let i=1;i<=128;i++){const b=Buffer.alloc(i);for(let j=0;j<b.length;j++){seed=(Math.imul(seed,1664525)+1013904223)|0;b[j]=seed&255}
 if(b.length>=4)b.writeInt32LE(20261217,0);
 try{const r=readOsuDb(b);assert.ok(r.maps.length<=r.count)}catch(e){assert.ok(e instanceof Error)}
 }
});


test('public source ships no online service modules, token endpoint or external catalog',()=>{
 for(const file of ['backend.mjs','public-osu.mjs'])assert.equal(fs.existsSync(new URL('../src/'+file,import.meta.url)),false);
 const main=fs.readFileSync(new URL('../main.mjs',import.meta.url),'utf8'), ui=fs.readFileSync(new URL('../src/app.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(main+ui,/https:\/\/osu\.ppy\.sh\/(oauth|api\/v2)/);
 const catalog=JSON.parse(fs.readFileSync(new URL('../src/catalog.json',import.meta.url),'utf8'));assert.deepEqual(catalog.maps,[]);
});
