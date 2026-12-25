// Read-only stable osu!.db format, documented by ppy/osu's Legacy database file structure.
class Reader{
 constructor(b){this.b=Buffer.isBuffer(b)?b:Buffer.from(b);this.p=0}
 check(n){if(!Number.isSafeInteger(n)||n<0||this.p+n>this.b.length)throw Error('Unexpected end of osu!.db')}
 skip(n){this.check(n);this.p+=n}
 byte(){this.check(1);return this.b[this.p++]}
 short(){this.check(2);let n=this.b.readUInt16LE(this.p);this.p+=2;return n}
 int(){this.check(4);let n=this.b.readInt32LE(this.p);this.p+=4;return n}
 float(){this.check(4);let n=this.b.readFloatLE(this.p);this.p+=4;return n}
 double(){this.check(8);let n=this.b.readDoubleLE(this.p);this.p+=8;return n}
 str(){let a=this.byte();if(a===0)return '';if(a!==11)throw Error('Invalid osu!.db string marker');let n=0,s=0;for(let i=0;i<5;i++){let b=this.byte();n+=(b&127)*2**s;if(!(b&128)){if(n>262144)throw Error('osu!.db string too long');this.check(n);let v=this.b.toString('utf8',this.p,this.p+n);this.p+=n;return v;}s+=7}throw Error('Invalid osu!.db string length')}
 count(max){let n=this.int();if(n<0||n>max)throw Error('osu!.db count is invalid');return n}
}
export function readOsuDb(buffer){
 if(!buffer||!Number.isSafeInteger(buffer.byteLength)||buffer.byteLength>128*1024*1024)throw Error('Invalid osu!.db size');
 const r=new Reader(buffer);let version=r.int();if(version<20140609||version>20400000)throw Error('Unsupported osu!.db version '+version);
 r.skip(4+1+8);r.str();const count=r.count(250000),maps=[];
 for(let i=0;i<count;i++){
 let end=null;if(version<20191106){let len=r.count(10000000);end=r.p+len}
 const artist=r.str();r.str();const title=r.str();r.str();const creator=r.str(),difficulty=r.str();r.str();const hash=r.str(),filename=r.str(),status=r.byte(),circles=r.short(),sliders=r.short(),spinners=r.short();r.skip(8);
 const ar=r.float(),cs=r.float();r.float();const od=r.float();r.double();const stars=[],modRatings=[];
 for(let mode=0;mode<4;mode++){let n=r.count(10000),nm=null,ratings=Object.create(null);for(let j=0;j<n;j++){if(r.byte()!==8)throw Error('Invalid mod marker');const flags=r.int(),marker=r.byte();if(marker!==12&&marker!==13)throw Error('Invalid star rating marker');const sr=marker===12?r.float():r.double();if(Number.isFinite(sr)&&sr>0&&sr<30){ratings[String(flags>>>0)]=sr;if(flags===0)nm=sr}}stars.push(nm);modRatings.push(ratings)}
 const length=r.int();r.skip(8);let tps=r.count(1000000);r.skip(tps*17);
 const id=r.int(),setId=r.int();r.skip(4+4+2+4);const mode=r.byte();r.str();r.str();r.skip(2);r.str();r.skip(1+8+1);const folder=r.str();r.skip(8+5+4+1);
 if(end!==null){if(end<r.p||end>r.b.length)throw Error('Invalid osu!.db entry length');r.p=end}
 if((mode===0||mode===3)&&stars[mode]!==null&&Number.isFinite(length)&&length>0&&length<=86400){
 const mapId=id>0?id:'local:'+hash;
 maps.push({id:mapId,mapId:id>0?id:null,setId:setId>0?setId:null,title,artist,creator,version:difficulty,mode:mode===3?'mania':'osu',stars:stars[mode],keys:mode===3&&Number.isFinite(cs)&&cs>=1&&cs<=18?Math.round(cs):null,ar:Number.isFinite(ar)?ar:null,od:Number.isFinite(od)?od:null,bpm:null,length,density:(circles+sliders+spinners)/length,objectCount:circles+sliders+spinners,modRatings:modRatings[mode],installed:true,localRating:true,status:status===4?'ranked':status===7?'loved':'local/unranked',folder,filename,hash});
 }
 }
 if(r.p+4>r.b.length)throw Error('osu!.db ended before permissions field');
 return {version,count,maps};
}
export function targetRange(preference,baseline){
 if(preference&&Number.isFinite(preference.min)&&Number.isFinite(preference.max)&&preference.min<preference.max)return {min:preference.min,max:preference.max,manual:true};
 if(Number.isFinite(baseline))return {min:Math.max(.5,baseline-.35),max:baseline+.8,manual:false};
 return {min:5,max:6,manual:false};
}
