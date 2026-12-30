import {original} from './product-continuity.mjs';
import {createHash} from 'node:crypto';
import {demoProfile,conflicts} from './product-demo.mjs';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,24);
function check(ok,message){
  if(!ok)throw Object.assign(Error(message),{status:400});
}
function text(value,label){
  check(typeof value==='string' && value.trim().length>=2 && value.length<=500,'请写明'+label);
  return value.trim();
}
const modes=['inferred','unknown'];
export const uncertain=d=>modes.includes(d?.support);
export function experiment(idea){
  const d=demoProfile(idea.script?.demo);
  if(!uncertain(d)||conflicts(d).length)return;
  const spec=idea.experiment||{};
  const kind=spec.kind??'effect';
  check(['context','effect','conflict'].includes(kind),'请区分使用情境、效果与已知冲突');
  const condition=text(spec.condition??idea.script?.scene?.condition??idea.locations?.[0]?.place??d.target,'试验条件');
  const logic=text(spec.logic??d.basis,'合理性或冲突依据');
  const method=text(spec.method??('在'+condition+'，对照操作前后相同位置，核查'+d.destination+'，排除'+d.counterexample),'最小验证方法');
  if(idea.script?.scene)check(condition===idea.script.scene.condition,'试验条件必须与实际演示条件一致');
  const id=hash([d,idea.locations,idea.need,kind,condition,logic,method,...(idea.script?.scene?[idea.script.scene]:[])]);
  return {id,kind,condition,logic,method,success:d.destination,failure:d.counterexample,
    state:kind==='conflict'?'rejected':'pending'};
}
function sourceKey(plan){
  return hash([plan.workspace.brief,plan.assets.filter(a=>original(plan,a)&&['产品外观','使用说明','实拍'].includes(a.role))
    .map(a=>[a.id,a.role,a.kind,a.duration])]);
}
export function beginTrials(plan,pool,count){
  const w=plan.workspace;
  const tests=pool.map((idea,index)=>{
    const test=experiment(idea);
    if(test)return {...test,index,candidateId:idea.candidateId,title:idea.title,demo:demoProfile(idea.script.demo)};
  }).filter(Boolean);
  if(!tests.length)return;
  check(new Set(tests.map(t=>t.id)).size===tests.length,'相同试验条件请合并后再提交');
  const source=sourceKey(plan);
  const history=w.trialHistory??[];
  for(const t of tests){
    const prior=history.findLast(h=>h.id===t.id&&h.source===source);
    if(prior)Object.assign(t,{state:prior.state,decision:prior.decision,source});
  }
  return {source,count,tests,key:hash([plan.revision,source,count,pool]),pool:structuredClone(pool)};
}
export function trialBrief(plan){
  const f=plan.workspace.feasibility;
  if(!f)return;
  return {key:f.key,count:f.count,tests:f.tests,shortfall:f.shortfall,
    sources:plan.assets.filter(a=>original(plan,a)&&['产品外观','使用说明','实拍'].includes(a.role)).map(({id,role,name,kind,duration})=>({id,role,name,kind,duration})),
    instructions:'仅核查现有资料，不生成媒体。按 docs/创作技能.md 的可行性试验逐项提交 feasibilityReview。换场景不得新增功效，缺依据保留待证。'};
}
export function retryTrial(plan,id){
  const f=plan.workspace.feasibility,t=f?.tests.find(x=>x.id===id);
  check(t && ['hold','rejected'].includes(t.state) && t.kind!=='conflict','仅重查待证或试验未通过项');
  check(f.source!==sourceKey(plan),'需要新增或更新本品依据后再试');
  f.key=hash([plan.revision,id,sourceKey(plan)]);
  f.source=sourceKey(plan);
  for(const x of f.tests){
    if(x.kind!=='conflict'&&(x===t||['verified','limited','hold'].includes(x.state))){
      x.state='pending';
      delete x.decision;
    }
  }
}
export function resolveTrials(plan,input){
  const w=plan.workspace,f=w.feasibility;
  check(f && input?.key===f.key && f.source===sourceKey(plan),'试验版本或依据已改变，请重新筛选');
  const pending=f.tests.filter(t=>t.state==='pending');
  check(pending.length&&Array.isArray(input.rows)&&input.rows.length===pending.length,'请逐项回传试验结论');
  const entries=pending.map(t=>{
    const row=input.rows.find(r=>r.id===t.id);
    check(row&&['limited','verified','hold','rejected'].includes(row.state),'缺少试验结论');
    const decision={reason:text(row.reason,'判断依据'),limit:text(row.limit,'限制或下一步')};
    if(['limited','verified'].includes(row.state)){
      const a=plan.assets.find(a=>a.id===row.asset);
      check(original(plan,a),'请指定项目内非生成的本品依据');
      check(row.compatible===true && row.noBackfire===true,'未排除使用冲突或反例');
      if(row.rank!==undefined){
        check(Array.isArray(row.rank)&&row.rank.length===4&&row.rank.every(x=>Number.isInteger(x)&&x>=0&&x<=5),'请核对试验后四项评分');
        decision.rank=[...row.rank];
      }
      decision.asset=a.id;
      decision.observation=text(row.observation,'证据位置及实际观察');
      if(row.state==='limited'){
        check(t.kind==='context' && row.sameUse===true && row.noNewClaim===true &&
          ['产品外观','使用说明','实拍'].includes(a.role),'仅同用途换场景可限定入围，不能据此增加功效');
      }else{
        check(row.outcome===t.demo.outcome && row.sameProduct===true,'必须核对同款和实际结果');
        if(a.role==='实拍'&&a.kind==='video'){
          const range=row.range;
          check(Array.isArray(range)&&range.length===2&&range.every(Number.isFinite)&&
            range[0]>=0&&range[0]<range[1]&&range[1]<=a.duration,'请核对实拍起止时间');
          decision.range=range;
        }else check(a.role==='使用说明'&&row.explicit===true,'新增功效需要同款实拍区间或明确说明，参考片和合成画面不能作证');
      }
    }
    return {id:t.id,state:row.state,decision,source:f.source,at:Date.now()};
  });
  entries.forEach((entry,i)=>Object.assign(pending[i],entry));
  w.trialHistory=[...(w.trialHistory||[]),...entries].slice(-144);
}
export function cleared(test){
  return test?.state==='limited'||test?.state==='verified';
}
export function inheritEvidence(plan,test){
  check(cleared(test)&&plan.assets.some(a=>a.id===test.decision.asset),'缺少试验依据');
  plan.workspace.trialHistory=[{...test,source:sourceKey(plan)}];
}
export function requireTrialEvidence(plan,script){
  if(!script?.trial)return;
  const t=plan.workspace.feasibility?.tests?.findLast(t=>t.id===script.trial.id)??plan.workspace.trialHistory?.findLast(t=>t.id===script.trial.id);
  check(cleared(t)&&t.source===sourceKey(plan)&&hash(t.decision)===hash(script.trial.decision),'试验依据已变化，请重新核对并送审');
}
