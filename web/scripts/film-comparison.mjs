import { createHash } from 'node:crypto';
import { craftView } from './creative-review.mjs';
import { storyNotes } from './selling-edit.mjs';
const hash=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex').slice(0,24);
const criteria=[
  ['hook','开场痛点','第一眼能看出困难或使用收益吗？','突出困难发生的位置，剪掉开场等待'],
  ['mechanism','核心卖点','静音时能看清结构、操作和收益的关系吗？','补能看见原理的角度，避免只展示外观'],
  ['contact','关键动作','决定效果的接触点或操作瞬间完整入画吗？','定位动作起止，出画时换机位或换素材'],
  ['proof','效果证据','同一目标前后差别明显、符合因果并有依据吗？','保留同尺度对照，收窄无依据的宣称'],
  ['pace','剪辑节奏','何时出现新信息？是否空等、重复或过快？','缩短无效等待，给结果留阅读时间'],
  ['sound','声音','完整试听，口播、操作声、静音策略是否支撑画面？','对齐声音与动作，缺少授权音色时保留待办'],
  ['captions','字幕','手机尺寸下可读且不挡关键区域吗？','压缩冗长字幕，避开接触点'],
  ['value','附加价值','参考片的次要收益有依据且适合这款产品吗？','有证据才采用，否则说明舍弃理由'],
  ['ending','结尾','能看清结果、使用反馈和下一步吗？','先展示结果，避免引导抢走注意力']
];
function check(v,message){if(!v)throw Object.assign(Error(message),{status:400})}
function text(v){
  check(typeof v==='string' && v.trim().length>=3 && v.length<=500,'请填写具体观察证据');
  return v.trim();
}
function range(v,duration){
  check(Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)&&v[0]>=0&&v[1]>v[0]&&v[1]<=duration+.001,'对比时间超出片段');
  return [...v];
}
export function comparisonPlan(plan){
  return plan.shots?.some(s=>s.beat) && plan.workspace &&
    (plan.workspace.need||plan.workspace.ideas?.[plan.workspace.selected]?.need);
}
import { selectedScript, spoken, requirePass } from './product-script.mjs';
export function comparisonView(plan,film){
  const need=comparisonPlan(plan);
  if(!need)return;
  const refs=plan.assets.filter(a=>a.role==='风格参考'&&a.kind==='video').map(({id,name,duration,hasAudio})=>({id,name,duration,hasAudio}));
  const shots=plan.shots.map(s=>[s.uid,s.beat,s.asset,s.offset,s.seconds,s.text,s.blocking,s.lens]);
  const script=selectedScript(plan.workspace);
  const source=hash([need,refs,shots,...(plan.workspace.director?[plan.workspace.director]:[]),plan.voice,plan.landscape,plan.workspace.brief,...(script?[script]:[])]);
  const key=film?.revision && hash([source,film.revision,film.duration,film.clips,film.cues]);
  const history=plan.workspace.comparisons||[];
  const last=history.at(-1);
  const current=key && last?.key===key ? last:undefined;
  const clips=(film?.clips||[]).filter(c=>c.kind!=='sound').map(c=>({uid:c.uid,start:c.start,end:c.end}));
  const rows=criteria.map(([id,label,question,fix])=>({id,label,question,fix,...current?.rows.find(r=>r.id===id)}));
  return {script,key,source,refs,rows,clips,referenceBeats:plan.workspace.director?.beats,notes:storyNotes(plan),
    stop:last?.stop,state:current?.state||(!key?'waiting':last?'stale':'pending'),
    previous:history.slice(-3).map(h=>({key:h.key,state:h.state,repair:h.repair,issues:h.rows.filter(r=>r.status!=='pass')}))};
}
export function requireComparison(plan,film,config){
  const view=comparisonView(plan,film);
  if(selectedScript(plan.workspace))requirePass(plan,'draft',0);
  if(view && plan.workspace.craft?.some(r=>r.skill))
    check(craftView(plan,config,film).every(r=>!r.skill||r.checks.film.status==='pass'),'请先复核当前方案正式绑定的创作技能');
  if(view)check(view.state==='pass','请先完成当前成片逐项对比，修正问题并复审');
}
function crop(box){
  check(Array.isArray(box)&&box.length===4&&box.every(Number.isFinite),'请定位完整可见的目标区域');
  const [x,y,w,h]=box;
  check(x>=0 && y>=0 && w>0 && h>0 && x+w<=1 && y+h<=1,'目标已出画，裁切无法恢复');
  const size=Math.max(.68,1.35*Math.max(w,h));
  check(size<.98,'没有安全放大空间');
  const left=Math.max(0,Math.min(1-size,x+w/2-size/2));
  const top=Math.max(0,Math.min(1-size,y+h/2-size/2));
  return {left,top,size};
}
function propose(plan,film,c,entry,raw){
  if(!raw || entry.status!=='fail' || !film.simple)return;
  const demo=selectedScript(plan.workspace)?.demo;
  if(demo && entry.id==='proof' && (entry.outcome!==demo.outcome ||
    !entry.noBackfire || !entry.outcomeVisible || !entry.outcomeEvidence))return;
  const shot=plan.shots.find(s=>s.uid===c.uid);
  if(!shot||shot.locked||shot.beat?.source||plan.shots.some(s=>s.beat?.source===shot.uid))return;
  const {uid}=shot;
  if(raw.kind==='focus'&&entry.visible===true&&['hook','mechanism','proof'].includes(entry.id)&&raw.visible===true)
    return {uid,kind:'focus',...crop(raw.box)};
  if(raw.kind==='caption'&&entry.id==='captions'&&shot.text && !plan.voice){
    const value=text(raw.text);
    check(value.length<shot.text.length && !/[\r\n<>\0]/.test(value)&&!value.includes('-->'),'请提供不改事实的短字幕');
    return {uid,kind:'caption',text:value};
  }
  if(raw.kind==='trim'&&entry.id==='pace'&&!plan.voice&&!shot.originalSound&&plan.assets.some(a=>a.id===shot.asset&&a.kind==='video')){
    const [a,b]=range(raw.keep,film.duration);
    check(a>=c.start&&b<=c.end&&b-a>=.75*shot.seconds&&b-a<shot.seconds-.04,'仅允许去掉镜头首尾少量空等');
    return {uid,kind:'trim',offset:a-c.start,seconds:b-a};
  }
}
export function recordComparison(plan,film,input){
  const view=comparisonView(plan,film);
  check(view?.key && view.key===input?.key,'工程或对照素材已变更，请重新审看');
  check(input.watched===true && input.listened===true,'需要完整审看和听音，静音片也应核对音轨');
  check(input.rows?.length===criteria.length&&Array.isArray(input.rows),'请逐项核对全部成片要求');
  const seen=new Set(),repairs=[];
  const rows=view.rows.map(({id,label,fix})=>{
    let raw=input.rows.find(r=>r?.id===id);
    check(['pass','fail','unknown'].includes(raw?.status),'请核对'+label);
    const entry={id,status:raw.status,range:range(raw.range,film.duration),evidence:text(raw.evidence)};
    const clip=view.clips.find(c=>c.uid===raw.uid && c.start<entry.range[1] && c.end>entry.range[0]);
    check(clip?.uid && plan.shots.some(s=>s.uid===clip.uid),'证据时间与镜头不符');
    if(id==='hook')check(entry.range[0]<Math.min(3,film.duration) && clip.start<3,'请定位开场');
    if(id==='ending')check(entry.range[1]>=film.duration-.5 && clip.end>=film.duration-.5,'请定位结尾');
    entry.uid=clip.uid;
    check(!seen.has(entry.evidence),'每项需有独立的成片观察');
    seen.add(entry.evidence);
    if(view.refs.length){
      const asset=view.refs.find(a=>a.id===raw.reference?.id);
      check(asset,'请定位实际风格参考视频');
      entry.reference={id:asset.id,range:range(raw.reference.range,asset.duration),evidence:text(raw.reference.evidence)};
      const director=plan.workspace.director;
      if(director)check(director.beats.some(b=>b.video===asset.id&&b.range[0]<entry.reference.range[1]&&entry.reference.range[0]<b.range[1]),'对照结论应回到已拆解的参考片段');
      check(entry.reference.evidence!==entry.evidence,'请分别观察两条视频');
    }
    entry.reason=text(raw.reason);
    if(['hook','mechanism','contact','proof'].includes(id)){
      if(typeof raw.visible!=='boolean' && entry.status==='pass')entry.status='unknown';
      if(raw.visible===false)entry.status='fail';
      entry.visible=raw.visible;
    }
    if(id==='proof' && raw.supported!==true && entry.status==='pass')entry.status='unknown';
    if(id==='sound' && (typeof raw.audible!=='boolean'||typeof raw.requiresVoice!=='boolean') && entry.status==='pass')entry.status='unknown';
    if(view.script){
      const checks=[];
      if(['hook','proof'].includes(id)){
        checks.push('phoneClear');
        if(view.refs.length)checks.push('notWeaker');
      }
      if(id==='proof' && view.script.demo){
        checks.push('outcomeVisible','noBackfire');
        if(view.script.trial)checks.push('withinScope');
        entry.outcome=raw.outcome;
        if(raw.outcome!==view.script.demo.outcome)entry.status='fail';
        if(raw.outcomeEvidence?.trim?.())entry.outcomeEvidence=text(raw.outcomeEvidence);
        else entry.status='fail';
      }
      if(id==='sound' && spoken(view.script)){
        checks.push('synced','voicePresent','audible');
        const track=view.script.audio==='voice'
          ?plan.assets.some(a=>a.id===plan.voice&&a.role==='配音')
          :plan.shots.some(s=>s.originalSound&&plan.assets.some(a=>a.id===s.asset&&a.hasAudio));
        if(!track)entry.status='fail';
      }
      for(const k of checks){
        entry[k]=raw[k]===true;
        if(!entry[k])entry.status='fail';
      }
    }
    if(id==='pace' && raw.idle){
      const [a,b]=range(raw.idle,film.duration);
      check(a>=clip.start&&b<=clip.end,'空等时间必须在关联镜头内');
      entry.idle=[a,b];
      if(b-a>=.3){
        entry.status='fail';
        if(!raw.edit && (a===clip.start || b===clip.end) && (b-a)<=(clip.end-clip.start)*.25)
          raw={...raw,edit:{kind:'trim',keep:a===clip.start?[b,clip.end]:[clip.start,a]}};
      }
    }
    if(['hook','mechanism','proof'].includes(id) && raw.box && raw.visible===true && !raw.edit)
      raw={...raw,edit:{kind:'focus',visible:true,box:raw.box}};
    if(id==='captions' && raw.shorter && !raw.edit)raw={...raw,edit:{kind:'caption',text:raw.shorter}};
    for(const flag of ['audible','requiresVoice','supported'])if(typeof raw[flag]==='boolean')entry[flag]=raw[flag];
    if(id==='sound' && raw.audible===false && raw.requiresVoice===true)entry.status='fail';
    if(id==='proof' && raw.supported===false)entry.status='fail';
    if(entry.status!=='pass')entry.fix=raw.fix?text(raw.fix):fix;
    let edit;
    try{edit=propose(plan,film,clip,entry,raw.edit)}catch(error){entry.fix=error.message}
    if(edit&&!repairs.some(e=>e.uid===edit.uid && e.kind===edit.kind))repairs.push(edit);
    return entry;
  });
  const history=plan.workspace.comparisons??=[];
  const prior=history.filter(h=>h.source===view.source);
  const state=rows.some(r=>r.status==='fail')?'fail':rows.some(r=>r.status==='unknown')?'unknown':'pass';
  const report={key:view.key,source:view.source,at:Date.now(),state,rows};
  const failed=prior.filter(h=>h.state==='fail');
  if(state==='pass'&&failed.length){
    check(!failed.some(h=>h.key===view.key),'不允许原版本失败后直接改判通过');
    report.recheck=text(input.recheck);
  }
  if(repairs.length){
    const signature=hash(repairs);
    if(prior.filter(h=>h.repair?.applied).length>=2||prior.some(h=>h.repair?.signature===signature))
      report.stop='重复纠错或达到两轮上限，需换方法';
    else report.repair={signature,edits:repairs};
  }
  history.push(report);
  return report;
}
