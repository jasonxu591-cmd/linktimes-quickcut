import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {inspectTimeline} from './edit-review.mjs';
import {statSync} from 'node:fs';
import {dirname} from 'node:path';
import {archivedProject,deliveryVideos,deliveryVideo,sectionDirectory,openableProject} from './project-status.mjs';
import {filmInfo} from './workspace-film.mjs';
import {digest,readJSON,readWorkspace} from './workspace-model.mjs';
import {identity} from './product-continuity.mjs';
import {selectedScript} from './product-script.mjs';
const run=promisify(execFile);
const requireThat=(ok,message)=>{if(!ok)throw Error(message)};
export function initReview(db){
  db.exec(`CREATE TABLE IF NOT EXISTS screenings(k TEXT PRIMARY KEY,body TEXT);
  CREATE TABLE IF NOT EXISTS checkpoints(k TEXT PRIMARY KEY, body TEXT);
  CREATE TABLE IF NOT EXISTS reviewHistory(seq INTEGER PRIMARY KEY,k TEXT,kind TEXT,body TEXT);
  CREATE TABLE IF NOT EXISTS batchChecks(k TEXT PRIMARY KEY,body TEXT);
  CREATE TABLE IF NOT EXISTS verdicts(k TEXT PRIMARY KEY,body TEXT);
  CREATE TABLE IF NOT EXISTS visualChecks(k TEXT PRIMARY KEY,body TEXT);
  CREATE TABLE IF NOT EXISTS outcomes(k TEXT PRIMARY KEY,product TEXT,body TEXT);
  CREATE INDEX IF NOT EXISTS outcomeProduct ON outcomes(product);`);
}
function read(db,table,key){
  const row=db.prepare('SELECT body FROM '+table+' WHERE k=?').get(key);
  return row&&JSON.parse(row.body);
}
function target(id){
  const dir=archivedProject(id),folder=dir&&sectionDirectory(dir,'delivery');
  const film=dir&&filmInfo(id,'latest')?.view;
  requireThat(folder&&film?.duration,'缺少 latest 工程或交付目录');
  const files=deliveryVideos(folder).filter(x=>dirname(x.id)==='latest');
  requireThat(files.length===1,'需要唯一的 latest 成片');
  const video=deliveryVideo(folder,files[0].id);
  requireThat(video,'成片已移走');
  const s=statSync(video.path);
  requireThat(s.mtimeMs+1>=film.updatedAt,'成片早于当前工程，请先核对版本');
  const audioPlan=selectedScript(readWorkspace(dir).plan.workspace)?.audio;
  const key=digest([id,film.revision,video.id,s.ino,s.size,s.ctimeMs,s.mtimeMs,audioPlan]);
  const timeline=inspectTimeline(openableProject(id,'latest'));
  requireThat(timeline.pictures>0,'无法定位画面剪点');
  const points=[...timeline.cuts,...film.clips.flatMap(c=>[c.start,c.end])];
  const cuts=[...new Set(points.filter(t=>t>.01&&t<film.duration-.01).map(t=>+t.toFixed(3)))].sort((a,b)=>a-b);
  return {id,key,dir,audioPlan,file:video.id,path:video.path,cuts,duration:film.duration};
}
// 64 horizontal comparisons per frame. Ignore a small border and subtitle zone.
export function signatures(bytes){
  const out=[];
  for(let i=0;i+72<=bytes.length;i+=72){
    let lo=0,hi=0,min=255,max=0;
    for(let j=0;j<64;j++){
      const p=i+j+(j>>3),v=bytes[p];
      min=Math.min(min,v);max=Math.max(max,v);
      if(v>bytes[p+1]){if(j<32)lo|=1<<j;else hi|=1<<(j-32)}
    }
    out.push(max-min<14?null:[lo,hi]);
  }
  return out;
}
function bits(n){
  n-=n>>>1&0x55555555;
  n=(n&0x33333333)+(n>>>2&0x33333333);
  return ((n+(n>>>4)&0x0f0f0f0f)*0x01010101)>>>24;
}
export function similarity(a,b){
  const left=new Set(),right=new Set();
  let run=0,at,prev=new Uint32Array(b.length+1);
  for(const [i,x] of a.entries()){
    const next=new Uint32Array(b.length+1);
    if(x)for(const [j,y] of b.entries()){
      if(!y||bits(x[0]^y[0])+bits(x[1]^y[1])>7)continue;
      left.add(i);right.add(j);
      next[j+1]=prev[j]+1;
      if(next[j+1]>run){run=next[j+1];at=[(i-run+1)/2,(j-run+1)/2]}
    }
    prev=next;
  }
  const fraction=Math.min(left.size/a.length,right.size/b.length);
  return {percent:Math.round(100*fraction),seconds:run/2,at,
    level:run>=3&&fraction>=.8?'block':run>=4||fraction>=.55?'review':'ok'};
}
async function scan(db,t){
  const saved=read(db,'screenings',t.key);
  if(saved)return saved;
  const media=await inspectMedia(t.path,t.duration);
  requireThat(target(t.id).key===t.key,'审查期间版本已变');
  const report=readJSON(openableProject(t.id,'latest'),'film-review.json',{});
  const value={...media,summary:report.audio,findings:report.findings,warnings:report.warnings};
  db.prepare('INSERT OR IGNORE INTO screenings VALUES(?,?)').run(t.key,JSON.stringify(value));
  return value;
}
export async function inspectMedia(path,expected){
  const t={path,duration:expected};
  const opts={timeout:180000,maxBuffer:16000000,encoding:'buffer'};
  const probe=await run('ffprobe',['-v','error','-show_entries','format=duration:stream=codec_type','-of','json',t.path],opts);
  const meta=JSON.parse(probe.stdout.toString()),duration=Number(meta.format.duration);
  requireThat(Math.abs(duration-t.duration)<.35,'成片时长与工程不一致');
  const audio=meta.streams.some(x=>x.codec_type==='audio');
  const args=['-nostdin','-v','info','-xerror','-i',t.path];
  if(audio)args.push('-map','0:a:0','-af','silencedetect=n=-45dB:d=0.5,volumedetect','-f','null','-');
  args.push('-map','0:v:0','-vf','fps=2,crop=iw*0.9:ih*0.8:iw*0.05:ih*0.05,scale=9:8:flags=area,format=gray','-f','rawvideo','pipe:1');
  const {stdout,stderr}=await run('ffmpeg',args,opts);
  const frames=signatures(stdout),log=stderr.toString();
  requireThat(frames.length&&Math.abs(frames.length/2-duration)<.6,'未完成全片扫描');
  const levels=[...log.matchAll(/(?:silence_(?:start|end)|mean_volume|max_volume):\s*[-.\d]+/g)].map(x=>x[0]);
  const peak=Number(log.match(/max_volume:\s*([-.\d]+)/)?.[1]);
  return {duration,audio,levels,frames,quiet:!audio||!Number.isFinite(peak)||peak<-55};
}
const text=x=>typeof x==='string'&&x.trim().length>=4&&x.length<=500;
export function validateReview(t,scan,input){
  const {picture,sound,cuts,status,played,fix}=input;
  requireThat(['pass','fail'].includes(status)&&text(picture)&&text(sound),'请分别填写画面与听音观察');
  requireThat(status==='pass'||text(fix),'请定位问题并说明修正办法');
  if(status==='pass'){
    requireThat(!(scan.quiet||!scan.audio)||!['voice','native'].includes(t.audioPlan),'本版要求人声但成片缺音或音量过低，请检查混音');
    requireThat(played===true&&(scan.quiet||!scan.audio?input.silent===true:true),'需完整播放，缺音轨时须核实静音设计');
    requireThat(Array.isArray(cuts)&&cuts.length===t.cuts.length&&cuts.every((x,i)=>x?.time===t.cuts[i]&&x.replayed===true&&text(x.note)),'请逐剪点回放并记录前后衔接');
  }
  return {status,picture,sound,cuts,fix,at:Date.now()};
}
export function approved(db,id){
  const t=target(id);
  requireThat(read(db,'verdicts',t.key)?.status==='pass','请先完成当前成片动态审看、听音及逐剪点复核');
  return t;
}
export function outcome(input){
  const {market,cohort,views,clicks,orders,days,source}=input;
  requireThat([market,cohort,source].every(x=>typeof x==='string'&&x.trim()&&x.length<=100),'请标明市场、对照组及数据来源');
  requireThat([views,clicks,orders,days].every(Number.isSafeInteger)&&days>0&&days<=365&&views>0&&orders>=0&&orders<=clicks&&clicks<=views,'请核对周期、曝光、点击与点击归因订单');
  const optional={};
  for(const k of ['starts','held','completed'])if(input[k]!=null){
    requireThat(Number.isSafeInteger(input[k])&&input[k]>=0,'请核对播放数据');
    optional[k]=input[k];
  }
  if(Object.keys(optional).length)requireThat(optional.starts>0&&['held','completed'].every(k=>optional[k]==null||optional[k]<=optional.starts),'请核对播放起始数与留存、完播人数');
  return {...optional,market:market.trim(),cohort:cohort.trim(),source:source.trim(),views,clicks,orders,days};
}
export function lessons(rows){
  const groups=new Map();
  for(const r of rows){
    const key=JSON.stringify([r.market,r.cohort,r.days,r.source,r.template,r.metric||"转化"]);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(r);
  }
  return [...groups.values()].map(group=>{
    const metric=group[0].metric||'转化';
    const measure={'前三秒留存':'held','完播':'completed','商品点击':'clicks','转化':'orders'}[metric];
    const denom=['completed','held'].includes(measure)?'starts':'views';
    const ranked=group.map(r=>({...r,ctr:r.clicks/r.views,orderRate:r.orders/r.views,
      rate:r[denom]&&r[measure]!=null?r[measure]/r[denom]:null})).sort((a,b)=>(b.rate??-1)-(a.rate??-1));
    const enough=ranked.length>=2&&ranked.every(x=>x[denom]>=1000&&x[measure]>=5&&x.rate!=null)&&ranked[0].rate>ranked[1].rate;
    return {metric,ranked,hypothesis:enough?'优先复测首位创意，保留对照组，不能推断因果':'样本不足或无明确领先，仅作记录'};
  });
}
export function learning(db,product){
  if(!product)return [];
  return lessons(db.prepare(`SELECT body FROM outcomes WHERE product=? AND k IN (SELECT k FROM verdicts WHERE json_extract(body,'$.status')='pass') ORDER BY rowid DESC LIMIT 100`).all(product).map(r=>JSON.parse(r.body)));
}
export async function reviewAction(db,i){
  const t=target(i.id);
  if(i.action==='inspect'){
    const {frames,...info}=await scan(db,t);
    return {...info,completed:read(db,'checkpoints',t.key)||[],history:historyFor(db,t.key),key:t.key,file:t.file,cuts:t.cuts,verdict:read(db,'verdicts',t.key),feedback:read(db,'outcomes',t.key)};
  }
  requireThat(t.key===i.key,'成片已变，请重新审片');
  if(i.action==='verdict'){
    const info=read(db,'screenings',t.key);
    requireThat(info,'请先完成技术扫描');
    const done=new Set(read(db,'checkpoints',t.key)||[]);
    if(i.status==='pass')requireThat(done?.has(-1)&&t.cuts.every((_,n)=>done.has(n)),'全片或剪点尚未播完');
    const row=validateReview(t,info,i);
    recordDecision(db,t.key,row);
    return row;
  }
  approved(db,i.id);
  const {plan}=readWorkspace(t.dir),product=identity(t.dir,plan);
  requireThat(product,'缺少同款产品外观依据，无法归入产品经验');
  const script=selectedScript(plan.workspace);
  const metric=(plan.workspace.ideas?.[plan.workspace.selected]?.strategy||plan.workspace.strategy)?.metric||"转化";
  const row={...outcome(i),metric,id:t.id,key:t.key,template:plan.workspace.recipeKey,opening:script?.opening,format:script?.format,test:script?.test,at:Date.now()};
  recordOutcome(db,t.key,product,row);
  return learning(db,product);
}
export async function visualReport(db,b){
  const rows=[],missing=[],pending=[],flags=[];
  for(let n=1;n<=b.n;n++){
    const item=b.items.find(x=>x.no===n);
    try{
      const t=target(item.id),r=await scan(db,t);

      if(r.frames.filter(Boolean).length<r.frames.length*.5)throw Error('有效画面不足');
      rows.push({no:n,t,frames:r.frames});
    }catch(e){missing.push({no:n,reason:item?.id?e.message:'尚未建工程'})}
  }
  let pairs=0;
  for(const [i,x] of rows.entries()){
    for(let j=0;j<i;j++){
      const y=rows[j],match=similarity(y.frames,x.frames);
      pairs++;
      if(match.level!=='ok'){
        if(b.variation==='口播测试')match.level='control';
        if(b.variation==='开场测试'){
          const head=similarity(y.frames.slice(0,Math.ceil((y.t.cuts[0]||1)*2)),x.frames.slice(0,Math.ceil((x.t.cuts[0]||1)*2)));
          if(head.percent<40)match.level='control';
        }
        const key=digest([b.id,b.variation,y.t.key,x.t.key]);
        const note=read(db,'visualChecks',key)?.note;
        if(note&&match.level==='review')match.level='checked';
        flags.push({left:y.no,right:x.no,key,note,...match});
      }
    }
    if(i%10===0)await new Promise(resolve=>setImmediate(resolve));
  }
  pending.length=0;
  for(const x of rows){
    requireThat(target(x.t.id).key===x.t.key,'审核期间成片变更，请重新核对');
    if(read(db,'verdicts',x.t.key)?.status!=='pass')pending.push(x.no);
  }
  flags.sort((a,b)=>['block','review','control','checked'].indexOf(a.level)-['block','review','control','checked'].indexOf(b.level));
  return {pairs,missing,pending,total:flags.length,flags:flags.slice(0,100),affected:[...new Set(flags.filter(f=>['block','review'].includes(f.level)).map(f=>f.right))],pass:!missing.length&&!pending.length&&!flags.some(f=>['block','review'].includes(f.level))};
}

// Only count short, real-time, foreground playback intervals. Seeking resets
// the current interval. A separate pass is required for each cut.
const sessions=new Map();
export function progress(state,i,scan,cuts,now=Date.now()){
  const cut=i.index===-1?null:cuts[i.index];
  requireThat(cut===null||Number.isFinite(cut),'未知剪点');
  const start=cut===null?0:Math.max(0,cut-.65),end=cut===null?scan.duration:Math.min(scan.duration,cut+.65);
  const t=i.time;
  requireThat(Number.isFinite(t)&&t>=0&&t<=scan.duration+.25&&(!scan.audio||i.audible===true),'播放位置或声音无效');
  const prev=state.last;
  if(i.begin){
    requireThat(Math.abs(t-start)<.13,'请从指定位置开始播放');
    state.last={t,startAt:now,now,index:i.index};
  }else{
    requireThat(prev&&prev.index===i.index&&now-prev.now<3000&&t>=prev.t&&t-prev.t<=(now-prev.now)/1000+.22&&t-start<=(now-prev.startAt)/1000+.22,'播放有中断或跳过，请重新播放本段');
    if(t>=end-.06){
      state.done.add(i.index);
      state.last=null;
    }else state.last={...prev,t,now};
  }
  return {done:[...state.done],end};
}
export function heartbeat(db,i){
  const t=target(i.id);
  requireThat(t.key===i.key,'版本已变化');
  const info=read(db,'screenings',t.key);
  requireThat(info,'请先扫描当前版本');
  if(sessions.size>200)sessions.delete(sessions.keys().next().value);
  const state=sessions.get(t.key)||{done:new Set()};
  sessions.set(t.key,state);
  if(!state.done.size)state.done=new Set(read(db,'checkpoints',t.key)||[]);
  const result=progress(state,i,info,t.cuts);
  if(!state.last)db.prepare('INSERT OR REPLACE INTO checkpoints VALUES(?,?)').run(t.key,JSON.stringify(result.done));
  return result;
}
export function reviewState(db,id){
  return latestVerdict(db,id)?.status||'pending'
}

export function resolveVisual(db,b,i){
  const ids=[i.left,i.right].map(n=>b.items.find(x=>x.no===n)?.id);
  const [a,c]=ids.map(id=>approved(db,id));
  const key=digest([b.id,b.variation,a.key,c.key]);
  requireThat(i.key===key&&text(i.note),'请复核当前两条成片并说明相似片段保留依据');
  const pair=similarity(read(db,'screenings',a.key).frames,read(db,'screenings',c.key).frames);
  requireThat(pair.level==='review','高度重复不能手工放行');
  db.prepare('INSERT OR REPLACE INTO visualChecks VALUES(?,?)').run(key,JSON.stringify({note:i.note,at:Date.now()}));
}
export function latestVerdict(db,id){
  try{return read(db,'verdicts',target(id).key)}catch{return undefined}
}

export function historyFor(db,key){
  return db.prepare('SELECT kind,body FROM reviewHistory WHERE k=? ORDER BY seq DESC').all(key).map(x=>({kind:x.kind,...JSON.parse(x.body)}));
}
function journal(db,key,kind,row,write){
  db.exec('SAVEPOINT record_entry');
  try{
    const table=kind==='feedback'?'outcomes':'verdicts';
    const previous=read(db,table,key);
    const insert=db.prepare('INSERT INTO reviewHistory(k,kind,body) VALUES(?,?,?)');
    if(previous&&!db.prepare('SELECT 1 FROM reviewHistory WHERE k=? AND kind=?').get(key,kind))insert.run(key,kind,JSON.stringify(previous));
    insert.run(key,kind,JSON.stringify(row));
    write();
    db.exec('RELEASE record_entry');
  }catch(e){db.exec('ROLLBACK TO record_entry; RELEASE record_entry');throw e}
}
export function recordDecision(db,key,row){
  journal(db,key,'review',row,()=>{
    db.prepare('INSERT OR REPLACE INTO verdicts VALUES(?,?)').run(key,JSON.stringify(row));
    db.prepare('DELETE FROM checkpoints WHERE k=?').run(key);
  });
  sessions.delete(key);
}
export function recordOutcome(db,key,product,row){
  journal(db,key,'feedback',row,()=>db.prepare('INSERT OR REPLACE INTO outcomes VALUES(?,?,?)').run(key,product,JSON.stringify(row)));
}
export function reviewStamp(db,id){
  try{
    const {key}=target(id),v=read(db,'verdicts',key);
    return {key,status:v?.status||'pending',at:v?.at};
  }catch{return {status:'pending'}}
}
