// Only consumer questions and shot facts cross the blind-review boundary.
export const designBrief='先确定购买后少了什么麻烦。用同一参照物设计起始阻碍、接触瞬间、产品单独带来的改变、用户接下来能做的事。先拍清改变再让人手收尾。以静音小屏为准，用侧光、反差或连续取段放大变化，不夸大能力。若移开、压弯、露底仍没解决原困境，就改变演示或保留待拍。';
import {localMotion,effectGuide} from './creative-path.mjs';
const evidenceScale=effectGuide+'同一对象前后构图不等于替代工具对照。不能仅因缺成片否决示意，也不能把推移当作收集、把姿势当作性能。';
export const buyerGuide=evidenceScale+'有 proofBoard 时，在每行返回 proofRead={visible,solves,observation,nextStep}。visible、solves 为布尔，分别表示静音能看清产品直接变化、该变化足以回应购买问题。observation 写在同一参照下前后具体差别，nextStep 写因此改变了哪项生活操作或为何没有，各至少六字。仅移动或仅讲结构不能自动算解决问题。下一步须回应实际生活任务。共用机位和手法时区分产品直接改变和使用者收益。若另有 buyerQuestion，再交 retention={kept,why}，kept 为布尔，why 至少六字，核对原购买理由在本稿哪一步兑现或为何丢失。改成避开困难、只讲操作、把原承诺交给助手或纸巾，均不能当作保住动机。';
export const editorScale=evidenceScale+'证据满分20。16分要求基准可定位、产品直接变化清楚、反例可否决、台词不越界；17至20分按静音辨识、连续性、真实去向与排除替代解释逐项加分。缺任一必要条件低于16并写明缺项。对明确示意只核验局部因果，不因没有完整实测扣分。若承诺实际功效则不能按示意计。纯风格偏好不扣分，发现新证据问题写明具体画面。';

export function proofBoard(s,all=false){
  const scene=s?.scene,d=s?.demo,m=scene?.motion;
  if(all&&scene&&d&&!m)return {operation:d.operation,outcome:d.outcome,basis:d.basis,
    evidence:d.operation==='display'?'核对结构能回答什么选购问题，禁止由外观推断性能':'独立判断操作、结果和使用边界',
    problem:d.pain,baseline:scene.baseline,contact:s.action||scene.pitch?.turn||d.basis,
    change:s.after||scene.pitch?.payoff||d.destination,trace:scene.check,limit:s.limit||scene.condition,
    benefit:d.benefit,reject:d.counterexample};
  if(!m||!d)return;
  return {operation:d.operation,outcome:d.outcome,basis:d.basis,
    ...(m.basis?{motionBasis:m.basis,motionOperation:m.operation}:{}),
    evidence:localMotion(s)?'可评局部示意，另查是否涉及实测或对照':'核对真实条件和对应依据',
    problem:d.pain,baseline:scene.baseline,contact:m.contact,change:m.change,
    trace:m.trace,limit:m.limit,benefit:d.benefit,reject:d.counterexample};
}
export function questions(s,items){
  const list=[];
  for(const item of items){
    const id=item.candidateId;
    const source=s?.repairsPending?.find(x=>x.id===id)?.source??id;
    const h=s?.history?.find(x=>x.id===source);
    if(!h)continue;
    list.push({id,buyerQuestion:h.buyerQuestion??{pain:h.pain,benefit:h.benefit,reason:h.reason||h.watch?.payoff||h.benefit,
      objection:h.objection,condition:h.watch?.boundary}});
  }
  return list;
}
export function readProof(raw){
  const {visible,solves,observation,nextStep}=raw||{};
  const detail=v=>typeof v==='string'&&v.trim().length>=6&&v.length<=400;
  if(typeof visible!=='boolean'||typeof solves!=='boolean'||!detail(observation)||!detail(nextStep)||observation.trim()===nextStep.trim())
    throw Object.assign(Error('请分别盲审静音画面实际变化和用户下一步收益'),{status:400});
  return {visible,solves,observation,nextStep};
}
export function auditBuyer(pending,item,row){
  if(!(pending.directionVersion>=4))return {};
  const result={};
  const detail=v=>typeof v==='string'&&v.trim().length>=6&&v.length<=400;
  const invalid=m=>{throw Object.assign(Error(m),{status:400})};
  if(proofBoard(item.script,pending.directionVersion>=5))result.proofRead=readProof(row.proofRead);
  const q=pending.questions?.find(x=>x.id===item.candidateId);
  if(q){
    const {kept,why}=row.retention||{};
    if(typeof kept!=='boolean'||!detail(why))invalid('请核对本次修订是否仍兑现原购买理由');
    result.buyerQuestion=q.buyerQuestion;
    result.retention={kept,why};
  }
  return result;
}
export function proofGap(w){
  if(w?.retention?.kept===false)return '修复丢失原购买理由，保留原方向并停止降级改写 · '+w.retention.why;
  if(w?.proofRead?.visible===false)return '静音看不清产品直接变化 · '+w.proofRead.observation;
  if(w?.proofRead?.solves===false)return '局部变化未解决购买问题 · '+w.proofRead.nextStep;
}

// A local process may show a visible change without proving a performance claim.
export function localSequence(script,shots){
  if(!script?.scene?.motion||script.scene.path?.test!=='illustration')return [];
  const contact=shots.findIndex(s=>s.beat?.role==='action'&&s.beat.effect?.expected==='change'&&
    (!script.scene.motion.basis||s.beat.localProof?.phase==='contact'));
  if(contact<0)return ['局部示意缺产品直接引起变化的动作镜头'];
  const result=shots.findIndex((s,i)=>i>=contact&&s.beat?.role==='result');
  if(result<0&&!shots[contact].beat.demoProof)return ['接触后需保留可见结果或在连续动作镜头内核验结果'];
  if(script.scene.motion.basis){
    const proof=shots.find(s=>s.beat?.demoProof)?.beat;
    const action=shots.find(s=>s.beat?.localProof?.phase==='contact')?.beat;
    const matches=beat=>Object.entries(script.scene.motion).every(([k,v])=>beat?.localProof?.[k]===v);
    const focus=proof?.proofFocus;
    if(!matches(action)||!matches(proof)||action.effect?.expected!=='change'||
       !['contact','change','trace','limit'].every(k=>focus?.[k]===script.scene.motion[k]))
      return ['附加动作或结果镜未绑定当前局部变化，请重核分镜'];
  }
  return [];
}
