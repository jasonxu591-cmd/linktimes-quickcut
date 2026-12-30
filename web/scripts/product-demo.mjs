import {historicalMatch,repeatedAttempt} from './free-review.mjs';
import {commercialGaps,viewingGap} from './creative-scout.mjs';
import {chooseMix,portfolio,compete} from './campaign-plan.mjs';
// The agent supplies observations from product evidence. Ratings only rank
// eligible demonstrations; they cannot override an incompatible outcome.
const outcomes={
  transfer:['retained','removed'], collect:['retained'], displace:['relocated'],
  fit:['engaged'], protect:['preserved'], transform:['changed'],
  experience:['observable'], display:['observable']
};
function check(value,message){
  if(!value)throw Object.assign(Error(message),{status:400});
}
export function demoProfile(raw){
  if(!raw)return;
  check(Object.hasOwn(outcomes,raw.operation),'请说明产品作用方式');
  const d={operation:raw.operation,outcome:raw.outcome,support:raw.support};
  check(Object.values(outcomes).flat().includes(d.outcome),'请说明实际变化类型');
  check(['documented','observed','inferred','unknown'].includes(d.support),'请区分产品依据与创作推测');
  for(const k of ['target','pain','benefit','destination','counterexample','basis']){
    const v=raw[k];
    check(typeof v==='string'&&v.trim().length>=2&&v.length<=300,'请补充演示依据 '+k);
    d[k]=v.trim();
  }
  return d;
}
export function conflicts(d){
  if(!d)return ['缺少演示对象、作用方式及结果依据'];
  const reasons=[];
  if(!outcomes[d.operation].includes(d.outcome))
    reasons.push('作用方式与结果不匹配，移动或堆积不能证明带走');
  if(d.destination===d.counterexample)reasons.push('成功与反例无法区分');
  return reasons;
}
export function objections(d,trial){
  const reasons=conflicts(d);
  if(d&&!['documented','observed'].includes(d.support)&&!['limited','verified'].includes(trial?.state))
    reasons.push(({rejected:'试验未通过',hold:'待补依据'})[trial?.state]||'待可行性试验');
  return reasons;
}
export function sameDemo(a,b,similar){
  if(!a||!b)return false;
  // Changing a room, script format or proof angle alone adds no buying motive.
  return ['pain','benefit','target'].filter(k=>similar(a[k],b[k])).length>=2;
}
export function revisedProof(a,parent){
  const w=a.insight?.watch,frames=a.creative?.frames;
  if(!w?.retention?.kept||!w.proofRead?.visible||!w.proofRead.solves)return false;
  if(!parent.frames||frames?.length!==3)return false;
  // An opening or wording change alone is not a new demonstration.
  return [1,2].some(i=>frames[i]&&parent.frames[i]&&frames[i]!==parent.frames[i]);
}
export function shortlist(candidates,count,similar,tests=[],history=[],retained=[],repair,pending=[]){
  check(Array.isArray(candidates)&&candidates.length<=36&&Number.isInteger(count)&&count>=1&&count<=12,'请核对候选及目标数量');
  const records=candidates.map((idea,index)=>{
    const demo=demoProfile(idea?.script?.demo);
    const test=tests.find(t=>t.index===index);
    const reasons=objections(demo,test);
    if(idea.assessment?.value){
      const assessment=idea.assessment;
      reasons.push(...commercialGaps(assessment));
      const source=pending.find(p=>p.id===idea.candidateId)?.source;
      const parent=source&&history.find(h=>h.id===source);
      const retry=parent&&repair?.rescue?.some(r=>r.id===source)&&
        revisedProof(assessment,parent);
      // A verified revision competes against every other concept, never itself.
      if(parent&&!retry&&assessment.insight?.watch?.retention?.kept&&
          assessment.insight.watch.proofRead?.solves&&assessment.insight.watch.proofRead.visible)
        reasons.push('修复未改变核心证明画面，需改变动作或结果，不能只换开头');
      const competitors=retry?history.filter(h=>h!==parent):history;
      const prior=competitors.find(h=>!(h.reserve&&!assessment.blocked)&&!retained.some(x=>x.candidateId===h.id)&&historicalMatch(assessment,demo,h,similar));
      if(prior)reasons.push('与此前方向 '+prior.id+' 的需求或画面重复');
      if(!prior&&!assessment.blocked&&repeatedAttempt(assessment,competitors,repair))
        reasons.push('纠错后仍重复失利动机与结果，改用未覆盖需求或另一种作用');
      if(assessment.rank[1]<3)reasons.push('结果与基准缺少可见差异');
      const burden=viewingGap(assessment);
      if(burden)reasons.push(burden);
      const reserve=!!(assessment.path&&assessment.blocked&&!reasons.length);
      if(reserve)reasons.push('缺少对应实拍，列入储备，不占主稿名额');
      return {index,reserve,candidateId:idea.candidateId,title:idea.title,place:idea.locations?.[0]?.place,demo,
        score:reasons.length?null:assessment.value.score,reasons,assessment,limited:test?.state==='limited'};
    }
    const proposed=test?.decision?.rank??idea?.rank;
    const assessment=idea.assessment;
    const rank=assessment?assessment.rank.map((v,i)=>Math.min(v,proposed[i])):proposed;
    check(Array.isArray(rank)&&rank.length===4&&rank.every(x=>Number.isInteger(x)&&x>=0&&x<=5),'候选需提供适配、可见、购买动机和可拍性四项 0–5 评分');
    if(rank[0]<4||rank.slice(1).some(x=>x<3))reasons.push('适配或表现力不足');
    const base=rank[0]*8+rank[1]*5+rank[2]*4+rank[3]*3;
    const deductions=[];
    if(assessment?.blocked)deductions.push(['缺同条件实拍',12]);
    if(assessment&&test?.state==='limited')deductions.push(['限条件使用',5]);
    const score=assessment&&reasons.length?null:base-deductions.reduce((s,x)=>s+x[1],0);
    return {index,title:idea.title,place:idea.locations?.[0]?.place,demo,rank,score,reasons,...(assessment?{assessment,base,deductions}:{})};
  });
  if(records.length&&records.every(r=>r.assessment?.value)){
    const duplicate=(a,b)=>sameDemo(a.demo,b.demo,similar);
    const {swaps,incumbents}=compete(records,retained,count+retained.length,duplicate);
    const open=records.filter(x=>!x.replaces);
    const chosen=[...swaps,...chooseMix(open,count,duplicate,incumbents)];
    check(records.every(r=>r.assessment.insight)||tests.length||chosen.length===count,'可区分的方向不足，请补充不同购买理由或实际证据');
    const other=records.filter(r=>r.reasons[0]==='备选');
    return {ideas:chosen.map(r=>candidates[r.index]),indices:chosen.map(r=>r.index),records,campaign:portfolio(chosen,other)};
  }
  const chosen=[];
  for(const r of [...records].sort((a,b)=>b.score-a.score)){
    if(r.reasons.length)continue;
    const match=chosen.find(x=>sameDemo(x.demo,r.demo,similar));
    if(match&&r.assessment)r.score=null;
    if(match)r.reasons.push('与候选 '+(match.index+1)+' 的演示对象、痛点或收益重复');
    else if(chosen.length===count)r.reasons.push('备选');
    else chosen.push(r);
  }
  check(tests.length||chosen.length===count,'仅有 '+chosen.length+' 个有依据且差异足够的方向。请补充候选或说明缺口，不要换标题凑数。'+records.flatMap(r=>r.reasons).slice(0,3).join('；'));
  return {ideas:chosen.map(r=>candidates[r.index]),indices:chosen.map(r=>r.index),records};
}
