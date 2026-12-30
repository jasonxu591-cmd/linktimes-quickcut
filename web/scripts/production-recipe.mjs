// Immutable, product-scoped production decisions. Never carry over approvals.
import {createHash} from 'node:crypto';
import {openSync,readSync,closeSync,statSync} from 'node:fs';
import {mediaFile} from './story-media.mjs';

const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const cache=new Map();
export function content(dir,a){
  const file=mediaFile(dir,a.id).path,s=statSync(file);
  const key=[file,s.size,s.ino,s.ctimeMs,s.mtimeMs].join('|');
  if(cache.has(key))return cache.get(key);
  const h=createHash('sha256'),buf=Buffer.allocUnsafe(256*1024),fd=openSync(file,'r');
  try{
    let n;
    while((n=readSync(fd,buf,0,buf.length,null)))h.update(buf.subarray(0,n));
  }finally{closeSync(fd)}
  if(cache.size>=4096)cache.clear();
  const value=h.digest('hex');
  cache.set(key,value);
  return value;
}
function check(ok,msg){if(!ok)throw Object.assign(Error(msg),{status:400})}
export function inspectSlots(plan,film){
  const clips=film.clips.filter(c=>c.kind!=='sound').sort((a,b)=>a.start-b.start);
  check(clips.length===plan.shots.length&&clips.length,'工程镜头已改变，请重新核对分镜');
  return plan.shots.map((s,i)=>{
    const c=clips[i],a=plan.assets.find(a=>a.id===s.asset);
    check(c.uid===s.uid&&Math.abs(c.end-c.start-s.seconds)<.04&&c.speed===1&&Math.abs(c.offset)<.04,
      '第 '+(i+1)+' 镜在 Studio 中已重排或变速，请先同步有效区间');
    check(a&&['实拍','可剪素材'].includes(a.role)&&!a.pendingRun&&!a.instructionsOnly&&s.beat?.role,'缺少可复用的已审分镜');
    const generated=!!a.generated||!!plan.workspace.runs?.some(r=>r.asset===a.id);
    const prior=plan.shots[i-1];
    const adjacent=prior&&prior.beat.role==="action"&&a.kind==="video"&&prior.asset===s.asset&&Math.abs((prior.offset||0)+prior.seconds-(s.offset||0))<.002;
    const start=s.offset??0,end=+(start+s.seconds).toFixed(4);
    check(Number.isFinite(start)&&start>=0&&(a.kind==='image'||end<=a.duration+.001),'原素材区间已失效');
    return {index:i+1,role:s.beat.role,proof:!!s.beat.demoProof,real:!!s.beat.requiresReal,
      insight:s.beat.insight,evidence:s.beat.evidence,seconds:s.seconds,lens:s.lens,
      source:s.beat.source?plan.shots.findIndex(x=>x.uid===s.beat.source)+1:adjacent?i:undefined,
      blocking:s.blocking?{...s.blocking,study:undefined}:undefined,
      beat:{role:s.beat.role,effect:s.beat.effect,motion:s.beat.motion,evidence:s.beat.evidence,insight:s.beat.insight,range:a.kind==='video'?[start,end]:undefined},
      editing:s.editing,sound:s.sound,speaker:s.speaker,asset:a.id,generated,start,end};
  });
}
export function recipe(plan,film,source,product,fingerprints){
  const w=plan.workspace,idea=w.ideas?.[w.selected],script=idea?.script||w.productScript;
  check(product&&script?.demo,'请先核对产品外观和产品脚本');
  const slots=inspectSlots(plan,film);
  check(slots.some(s=>s.proof),'缺少卖点证明镜头');
  const fixed={operation:script.demo.operation,outcome:script.demo.outcome,target:script.demo.target,
    counterexample:script.demo.counterexample,limit:script.trial?.decision.limit||script.limit};
  const baseline=profile('母版',plan.shots,script,plan.assets.map(a=>({...a,contentHash:fingerprints[a.id]})),plan.voice,film);
  const key=digest([source,product,film.revision,script,slots,fingerprints,baseline,w.market,plan.mix]);
  return {baseline,key,source,product,fingerprints,slots,fixed,createdAt:Date.now(),revision:film.revision,
    script,need:idea?.need||w.need,strategy:idea?.strategy||w.strategy,market:w.market,mix:plan.mix,
    lessons:(w.craft||[]).filter(x=>x.test).map(({text,test,generate,edit})=>({text,test,generate,edit})),
    changes:(w.comparisons||[]).flatMap(x=>x.rows.filter(r=>r.status==='fail').map(r=>r.fix)).slice(-12)};
}
export function variation(no,mode,template){
  const axes=mode==='开场测试'?['开场']:mode==='口播测试'?['口播']:['开场','场景','口播','证明视角','收尾'];
  const axis=axes[(no-1)%axes.length];
  return {axis,sequence:Math.floor((no-1)/axes.length)+1,roles:template.slots.map(s=>s.role),
    message:mode==='组合裂变'?'保持证明动作，至少改变两项可观察内容':'只改变'+axis+'，保持其他变量'};
}
export function checkSlots(t,item){
  const d=item.script?.demo;
  check(d&&['operation','outcome','target','counterexample'].every(k=>d[k]===t.fixed[k]),'不能改变成熟模板的作用对象、结果或反例');
  check(d.support===t.script.demo.support&&item.script.limit===t.script.limit,"模板证据范围不得改变");
  check(item.shots.length===t.slots.length,'镜头数量与生产模板不一致');
  for(const [i,s] of item.shots.entries()){
    const slot=t.slots[i];
    check(s.beat?.role===slot.role&&!!s.beat.demoProof===slot.proof,'第 '+(i+1)+' 镜职责或核心证明已变化');
    check(!slot.real||s.beat.requiresReal,'实拍证明不得降级');
    if(slot.source){
      const prev=item.shots[i-1];
      check(prev&&s.asset===item.shots[slot.source-1]?.asset,"连续素材来源已变化");
      check(s.asset===prev.asset&&Math.abs((s.offset||0)-(prev.offset||0)-prev.seconds)<.002,'连续动作必须使用相邻区间');
    }
  }
}
export function inLibrary(asset,start,seconds){
  return !asset?.library||asset.library.ranges.some(([a,b])=>start>=a-.001&&start+seconds<=b+.001);
}
const clean=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');
function textScore(a,b){
  if(!a||!b)return 0;
  if(a===b)return 1;
  const pairs=t=>new Set(Array.from(t).slice(1).map((x,i)=>t[i]+x));
  const A=pairs(a),B=pairs(b);
  return 2*[...A].filter(x=>B.has(x)).length/Math.max(1,A.size+B.size);
}
export function profile(no,shots,script,assets,voice,film){
  const byId=new Map(assets.map(a=>[a.id,a]));
  const media=id=>byId.get(id)?.contentHash||id;
  const ordered=film?film.clips.filter(c=>c.kind!=='sound').sort((a,b)=>a.start-b.start):null;
  const pieces=ordered?ordered.map(c=>{
    const s=shots.find(x=>x.uid===c.uid);
    check(s&&s.asset&&c.speed>0,'第 '+no+' 条工程存在未关联素材，请先核对');
    const offset=(s.offset||0)+c.offset,seconds=(c.end-c.start)*c.speed;
    check(inLibrary(byId.get(s.asset),offset,seconds),'工程取段超出复用许可');
    return {...s,offset,seconds};
  }):shots;
  const spans=pieces.map(s=>[media(s.asset),s.offset||0,(s.offset||0)+s.seconds]);
  const captions=clean((film?film.cues:shots).map(s=>s.text||'').join(''));
  return {no,spans,captions,opening:clean(script?.opening||shots[0]?.text),
    line:clean(script?.line),voice:voice?media(voice):'',duration:spans.reduce((n,[,a,b])=>n+b-a,0)};
}
function overlap(a,b){
  let common=0;
  for(const [id,start,end] of a.spans){
    const hits=b.spans.filter(x=>x[0]===id&&x[1]<end&&x[2]>start).sort((p,q)=>p[1]-q[1]);
    let last=start;
    for(const [,x,y] of hits){
      common+=Math.max(0,Math.min(end,y)-Math.max(last,x));
      last=Math.max(last,y);
    }
  }
  return common/Math.max(.001,a.duration);
}
export function comparePair(a,b,mode){
  const visual=Math.min(overlap(a,b),overlap(b,a));
  const opening=textScore(a.opening,b.opening),line=textScore(a.line,b.line),captions=textScore(a.captions,b.captions);
  const voice=!!a.voice&&a.voice===b.voice;
  const sameFirst=a.spans[0]?.[0]===b.spans[0]?.[0]&&Math.abs(a.spans[0][1]-b.spans[0][1])<.25;
  const controlled=mode==='口播测试'||mode==='开场测试';
  const changes=Number(!sameFirst||visual<.8)+Number(opening<.78&&!!(a.opening||b.opening))+
    Number(a.line||b.line?line<.78:captions<.78&&!!(a.captions||b.captions));
  let reason;
  if(mode==='口播测试'){
    if(!a.line||!b.line||!b.voice||line>=.8||voice)reason='口播测试未更换有效台词或配音';
    else if(JSON.stringify(a.spans)!==JSON.stringify(b.spans)||a.opening!==b.opening)reason='口播测试改变了画面或开场';
  }else if(mode==='开场测试'){
    if(a.voice!==b.voice||a.line!==b.line||a.captions!==b.captions)reason='开场测试改变了口播、配音或字幕';
    else if(sameFirst||visual>=.98)reason='开场测试缺少新的开头';
    else if(JSON.stringify(a.spans.slice(1))!==JSON.stringify(b.spans.slice(1)))reason='开场测试改变了主体素材';
  }else if(visual>=.98&&sameFirst)reason='画面与入点高度重复';
  else if(visual>=.75&&(voice||line>=.82||captions>=.85))reason='大段素材重叠且台词、配音或字幕相近';
  else if(mode==='组合裂变'&&changes<2)reason='组合裂变的有效差异不足两项';
  if(!reason&&(controlled||visual<.5&&opening<.8&&!voice&&line<.8))return;
  return {left:a.no,right:b.no,level:reason?'block':'warn',reason:reason||'复核重复内容与共用素材',
    visual:Math.round(visual*100),opening:Math.round(opening*100),line:Math.round(line*100),captions:Math.round(captions*100),voice};
}
export function audit(rows,mode,baseline){
  const all=baseline?[baseline,...rows]:rows;
  const flags=[];
  for(let i=0;i<all.length;i++)for(let j=0;j<i;j++){
    const f=comparePair(all[j],all[i],mode);
    if(f)flags.push(f);
  }
  flags.sort((a,b)=>Number(b.level==='block')-Number(a.level==='block'));
  return {count:rows.length,pairs:all.length*(all.length-1)/2,blocked:flags.filter(x=>x.level==='block').length,
    affected:[...new Set(flags.filter(x=>x.level==='block').map(x=>x.right))],total:flags.length,flags:flags.slice(0,100)};
}

// The caller may override each shot. Inherited media is usable only when the
// new project explicitly imported it and its approved range covers this cut.
export function expandRecipe(t,d,assets){
  if(!t)return d;
  const {trial,reference,...base}=t.script;
  const script={...base,...d.script,reference:d.script?.reference??(assets.some(a=>a.role==='风格参考')?reference:'none')};
  check(!trial||d.experiment,'原模板有条件限制，请在本轮重新核查');
  check(script.demo?.support===base.demo.support&&script.limit===base.limit,'模板证据范围不得改变');
  check(!d.shots||d.shots.length===t.slots.length,'按模板镜头编号提供变化或改用自由创作');
  const shots=t.slots.map((slot,i)=>{
    const overrides=d.shots?.[i]||{};
    const inherited=assets.find(a=>a.id===slot.asset&&a.library?.key===t.key);
    const same=inherited&&(!overrides.asset||overrides.asset===slot.asset);
    const editing=slot.editing?{grade:slot.editing.grade,cut:slot.editing.cut,gain:slot.editing.gain}:undefined;
    const s={lens:slot.lens,seconds:slot.seconds,...(same?{asset:slot.asset,offset:slot.start,blocking:slot.blocking}:{}),
      ...overrides,editing:editing||overrides.editing?{...editing,...overrides.editing}:undefined,
      beat:{...(same?slot.beat:{}),...overrides.beat,role:slot.role,requiresReal:slot.real||!!overrides.beat?.requiresReal}};
    check(s.asset&&s.blocking,'请为模板第 '+slot.index+' 镜匹配现有素材并核对动作');
    if(same)check(inLibrary(inherited,s.offset,s.seconds),'复用时间越界，请换素材或重新取段');
    return s;
  });
  return {...d,shots,script};
}

// Prefer the higher scoring candidate within a group. Previously admitted
// children and the master remain fixed when a later group is reviewed.
export function reviewVariants(batch,items,assets,results){
  const accepted=[batch.recipe.baseline,...batch.items.filter(x=>x.id&&x.fingerprint).map(x=>x.fingerprint)];
  for(const result of [...results].sort((a,b)=>b.score-a.score)){
    if(!result.passed)continue;
    const item=items[result.index];
    const row=profile(item.no,item.shots,item.script,assets,item.voice);
    const conflict=accepted.map(a=>comparePair(a,row,batch.variation)).find(f=>f?.level==='block');
    if(!conflict){accepted.push(row);continue}
    result.passed=false;
    result.reasons.push('与'+(conflict.left==='母版'?'母版':'第 '+conflict.left+' 条')+'冲突，'+conflict.reason);
    result.fix=conflict.reason+'。'+variation(item.no,batch.variation,batch.recipe).message;
  }
}
