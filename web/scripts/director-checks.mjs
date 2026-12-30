import {localSequence} from './buyer-proof.mjs';
import {requiresEvidence,localMotion,checkIdeaProof} from './creative-path.mjs';
import {profile,hazardKeys} from './campaign-plan.mjs';
// A scene is a change in use conditions, not a change of decor.
const normalize=x=>String(x??'').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]/gu,'');
const required=(ok,msg)=>{if(!ok)throw Object.assign(Error(msg),{status:400})};
const axes={
  fit:['形状与尺寸','配合方向','接合与悬空'],
  display:['整体与局部','遮挡与视角','易混淆的结构'],
  transfer:['附着程度与材质','接触界面','原处、终点与承接面'],
  collect:['分散程度','容量与入口','遗漏和回落'],
  displace:['阻力和起点','移动路径','终点和回弹'],
  transform:['初始状态','作用强度与时长','恢复后的同条件复查'],
  protect:['暴露条件','防护范围','未受保护的对照'],
  experience:['原有办法','操作姿势与负担','操作中断或遮挡']
};
export function discovery(facts=[]){
  return Object.entries(axes).map(([operation,variables])=>({operation,variables,
    prompts:['日常使用','原办法受限','接近失效边界'].map(stage=>
      [stage,facts.find(f=>f.kind==='operation')?.text,variables.join('、')].filter(Boolean).join(' · '))}));
}
export function sceneSpec(raw){
  required(raw,'请补充使用条件、可见基准、核验方式和失败后的替代方案');
  const result={};
  for(const k of ['condition','baseline','check','fallback']){
    required(typeof raw[k]==='string'&&normalize(raw[k]).length>=2&&raw[k].length<=240,'请具体说明场景 '+k);
    result[k]=raw[k].trim();
  }
  required(new Set(Object.values(result).map(normalize)).size===4,'使用条件、基准、核验和替代方案不能重复');
  required(['structure','process','performance'].includes(raw.claim),'请区分结构、操作与实际效果');
  if(raw.motion!=null){
    const keys=['contact','change','trace','limit'];
    required(keys.every(k=>typeof raw.motion[k]==='string'&&raw.motion[k].trim().length>=6&&raw.motion[k].length<=400)&&
      new Set(keys.map(k=>normalize(raw.motion[k]))).size===4,'分别说明接触、变化、去向和效果边界');
    result.motion=Object.fromEntries(keys.map(k=>[k,raw.motion[k].trim()]));
    if(raw.motion.basis!=null||raw.motion.operation!=null){
      required(['experience','displace','transform'].includes(raw.motion.operation)&&
        typeof raw.motion.basis==='string'&&normalize(raw.motion.basis).length>=2&&raw.motion.basis.length<=300,
        '附加动作需指定作用类型及本品操作依据原文');
      Object.assign(result.motion,{operation:raw.motion.operation,basis:raw.motion.basis.trim()});
    }
  }
  if(raw.pitch!=null){
    const {form,hook,turn,payoff}=raw.pitch;
    required(['story','challenge','reply','comparison','reveal','routine','tutorial'].includes(form),'核对叙事形式');
    required([hook,turn,payoff].every(v=>typeof v==='string'&&normalize(v).length>=3&&v.length<=160)&&
      new Set([hook,turn,payoff].map(normalize)).size===3,'分别写首秒画面、转折和可见结果');
    result.pitch={form,hook,turn,payoff};
  }
  if(raw.motive!=null){
    required(['problem','comparison','trust','fit','ease','discovery'].includes(raw.motive),'核对购买动机类别');
    result.motive=raw.motive;
  }
  if(raw.hazards!=null){
    required(Array.isArray(raw.hazards)&&raw.hazards.length<=8&&raw.hazards.every(k=>hazardKeys.includes(k)),'核对动作难点');
    result.hazards=[...new Set(raw.hazards)];
  }
  return {...result,claim:raw.claim,...(raw.path?{path:structuredClone(raw.path)}:{})};
}
export function needsProof(script){
  const d=script?.demo;
  if(script?.scene?.motion)return !localMotion(script)||!!(script.scene.path&&script.scene.path.test!=='illustration');
  return !!script?.scene && (requiresEvidence(script.scene.path)||script.scene.claim==='performance'||d?.support==='observed'||
    !['fit','display','experience'].includes(d?.operation));
}
export function assess(item,director,market){
  const {script,locations,strategy}=item,d=script.demo,scene=script.scene;
  const place=locations?.[0]?.place,real=needsProof(script);
  const clips=director.inventory.filter(c=>c.location===place&&c.target===d.target&&c.fit&&c.visible&&
    (!c.range||c.continuous));
  const usable=clips.filter(c=>real?c.real&&c.range&&c.continuous&&c.role==='result'&&
    c.condition===scene.condition:c.role===(d.operation==='display'?'detail':'action')&&(d.operation==='display'||c.range));
  const refs=market?.sources?.filter(s=>strategy?.refs?.includes(s.id)&&s.url)||[];
  const study=locations?.[0]?.study;
  const matched=director.beats.some(b=>b.video===study?.video&&study?.range?.[0]<b.range[1]&&study.range[1]>b.range[0]&&
    b.role===(real?'result':d.operation==='display'?'detail':'action'));
  const reasons=[];
  const blocked=real&&!usable.length;
  if(blocked)reasons.push('需同条件本品实拍，核对'+scene.check);
  if(!refs.length)reasons.push('市场动机待验证');
  if(!matched)reasons.push('缺对应职责的参考片段');
  if(!usable.length&&!real)reasons.push('无匹配库存，需设计示意镜头');
  const contrast=![scene.baseline,d.counterexample].some(x=>normalize(x)===normalize(d.destination));
  const topics=new Set(refs.map(s=>s.topic));
  const purchase=topics.has('objection')||topics.has('alternative');
  const domains=new Set(refs.map(r=>new URL(r.url).hostname.replace(/^www\./,'')));
  const rank=[d.support==='observed'&&usable.length?5:4,
    !contrast?2:usable.length?5:matched?4:3,
    purchase&&domains.size>1?5:purchase?4:3,
    usable.length?5:blocked?3:matched||d.operation==='display'?4:3];
  const assessment={rank,blocked,real,reasons,clips:usable.map(({id,range})=>({id,range})),
    status:blocked?'待补实拍':usable.length?'有候选区间，待逐镜核验':'可设计示意，待确认画面',
    fallback:scene.fallback,axes:axes[d.operation]};
  return {...assessment,...profile(item,refs,assessment,director.experience)};
}
export function proofShots(item,shots,assets,runs=[],director){
  if(item?.assessment?.insight?.watch){
    const issues=checkIdeaProof(item);
    if(issues.length)return issues;
  }
  if(!needsProof(item?.script))return localSequence(item?.script,shots);
  const errors=[];
  if(!shots.some(s=>s.beat?.role==='result'))errors.push('缺少实际结果镜头');
  const pair=item.script.scene.path?.test==='comparison';
  if(pair&&!shots.some(s=>s.beat?.role==='pain'))errors.push('公平对照缺基准镜头');
  for(const s of shots.filter(s=>['action','result'].includes(s.beat?.role)||(pair&&s.beat?.role==='pain'))){
    const a=assets.find(x=>x.id===s.asset),[start,end]=s.beat.range||[];
    const offset=s.offset??0;
    if(!a||a.role!=='实拍'||a.kind!=='video'||a.generated||a.pendingRun||a.instructionsOnly||
      runs.some(r=>r.asset===a.id)||!Number.isFinite(start)||!Number.isFinite(end)||start<0||
      !(s.seconds>0&&start<=offset&&offset+s.seconds<=end+.001&&end<=a.duration+.001)||
      !director?.inventory.some(c=>c.id===a.id&&c.real&&c.fit&&c.visible&&c.continuous&&c.target===item.script.demo.target&&
        c.location===item.locations?.[s.blocking?.location??0]?.place&&c.condition===item.script.scene.condition&&
        c.role===s.beat.role&&c.range?.[0]<=offset&&offset+s.seconds<=c.range[1]+.001))
      errors.push('实际动作和结果须绑定同条件、已核验的本品实拍区间');
  }
  return [...new Set(errors)];
}
export function blindItems(items){
  return structuredClone(items).map(item=>{
    for(const k of ['rank','assessment','verdict','craft','poolIndex'])delete item[k];
    if(item.script?.scene?.path)delete item.script.scene.path.reason;
    if(item.script?.trial?.decision)delete item.script.trial.decision.rank;
    return item;
  });
}
export function auditScene(item,row,assets){
  const scene=item.script?.scene;
  if(!scene)return [];
  const errors=[];
  const fields=[row.baselineCheck,row.failureTest,row.outcomeEvidence,row.countercheck];
  if(fields.some(x=>typeof x!=='string'||x.length>500))errors.push('请提交独立核验文字');
  const answers=fields.map(normalize);
  const copies=[...Object.values(scene),...Object.values(item.script.demo),row.evidence].map(normalize);
  if(answers.some(x=>x.length<2||copies.includes(x))||new Set(answers).size!==answers.length)
    errors.push('独立复核须分别说明基准、否决条件、结果证据与反例，不可复述原案');
  if(!assets.some(a=>a.id===row.evidenceAsset&&['产品外观','使用说明','实拍'].includes(a.role)&&!a.generated&&!a.pendingRun))
    errors.push('缺少可复核的原始依据');
  return errors;
}

// Expand agent observations as hypotheses only. Never inherit the base claim as evidence.
export function branchScenes(rows){
  return rows.flatMap(r=>{
    if(!r.conditions?.length)return [r];
    required(Array.isArray(r.conditions)&&r.conditions.length<=8&&r.candidateId,'请标记母题编号和最多八组变化条件');
    const seen=new Set([normalize(r.scene?.condition)]);
    const {conditions,...base}=r;
    return [base,...conditions.map((variant,i)=>{
      const scene=sceneSpec(variant.scene);
      required(!seen.has(normalize(scene.condition)),'不能仅换布景重复同一使用条件');
      seen.add(normalize(scene.condition));
      required(['context','effect','conflict'].includes(variant.kind),'请核对换场景、新效果或冲突');
      for(const k of ['pain','destination','counterexample'])required(normalize(variant[k]).length>=2,'请核对变化条件的痛点、结果和反例');
      const kind=variant.kind==='context'&&
        (scene.claim!==base.scene?.claim||variant.benefit&&variant.benefit!==base.demo.benefit)?'effect':variant.kind;
      return {...base,candidateId:base.candidateId+'_'+(i+1),scene,use:variant.use,
        location:variant.location||base.location,voice:variant.voice,refs:variant.refs||[],
        demo:{...base.demo,support:'inferred',pain:variant.pain,benefit:variant.benefit||base.demo.benefit,
          destination:variant.destination,counterexample:variant.counterexample},
        experiment:{kind,condition:scene.condition,method:scene.check,logic:variant.logic||base.demo.benefit}};
    })];
  });
}

// Supplemental footage belongs to the draft. It never changes the approved idea.
export function draftDirector(w){
  if(!w.extraProof?.length||!w.director)return w.director;
  return {...w.director,inventory:[...w.extraProof,...w.director.inventory]};
}
