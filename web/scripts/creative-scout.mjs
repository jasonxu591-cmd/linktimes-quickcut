import {proofGap} from './buyer-proof.mjs';
import {directionGuide} from './directing.mjs';
import {creativeDirections,writingInstructions} from './creative-plan.mjs';
import {mixGap,corrections,visualDuplicate} from './free-review.mjs';
import {checkIdeaProof,changeGuide,paths,pathKind,mixLimit,crowded} from './creative-path.mjs';
// Qualifications precede all mix bonuses. Production evidence remains a separate gate.
import {randomUUID} from 'node:crypto';
export const policy={appeal:2.5,minimum:70,intent:2,fit:2,stalls:3};
export function commercialGaps(a){
  if(!a?.insight)return [];
  const g=a.insight.grades;
  return [a.value.score<policy.minimum&&'商业分 '+a.value.score+' 低于 '+policy.minimum,
    (g.intent??g.switch)[0]<policy.intent&&'缺乏具体购买动机',
    g.fit[0]<policy.fit&&'产品与需求关联不足'].filter(Boolean);
}
export function viewingGap(a){
  const {watch,grades}=a.insight||{};
  if(!watch)return;
  if(watch.conflict)return watch.conflict;
  const gap=proofGap(watch);
  if(gap)return gap;
  if(watch.owner==='external')return '主要收益依赖手工或剪辑，需展示产品直接产生的变化';
  if(watch.mode==='manual')return '纯说明只作辅助镜头，重新寻找生活转折和产品带来的变化';
  if(watch.effectKey&&(grades.proof[0]<2||grades.reward[0]<3||grades.intent[0]<3))
    return '购买欲或可见回报不足，需要明确动作带来的收益并重新盲评';
  if(watch.burden==='unreadable'||(watch.burden==='complex'&&Math.min(grades.stay[0],grades.reward[0])<=2))
    return '证明负担过重，需简化后重评 · '+watch.simplify;
  if(a.creative?.score<policy.appeal||grades.stop?.[0]<2||grades.reward?.[0]<2)
    return '吸引力不足，重做开场和可见回报后独立复评';
}
export function startScout(target){
  return {target,round:0,stalls:0,history:[],reserve:[],contexts:[],state:'evaluating',retained:0};
}
export function briefForScout(w){
  const s=w.scouting;
  if(!s||s.state!=='search')return;
  const missing=s.target-s.retained;
  const lenses=['从结果、使用满足感或日常习惯找无需竞品衬托的理由','换到有明确时间压力、双手占用或社交顾虑的时刻，展示产品如何解除限制','从拒买理由反推可现场验证的独特结构，保留反例和使用边界'];
  const used=w.ideas.map(x=>x.assessment.insight?.watch?.mode);
  const explore=['outcome','story','sensory','objection'].filter(k=>!used.includes(k));
  const repair=s.repair??corrections(s,w.ideas);
  return {...creativeDirections(w),repair,explore,key:s.key,missing,focus:repair.focus??lenses[(s.round-1)%lenses.length],target:s.target,round:s.round+1,policy,market:w.market,
    paths,limit:mixLimit(s.target),full:Object.keys(paths).filter(kind=>crowded(w.ideas,{assessment:{path:{kind}}},s.target)),
    facts:w.director?.facts,inventory:w.director?.inventory,
    reserve:(s.reserve||[]).map(x=>({claim:x.assessment.path.claim,boundary:x.assessment.insight?.watch?.boundary,missing:x.assessment.request?.check})),
    kept:w.ideas.map(i=>({kind:pathKind(i),pain:i.script.demo.pain,benefit:i.script.demo.benefit,frames:i.assessment.creative.frames})),
    excluded:s.history.slice(-48).map(({pain,benefit,reasons,objection,watch})=>({pain,benefit,reasons,objection,simplify:watch?.simplify})),
    instructions:writingInstructions+directionGuide+changeGuide+'先看 repair.rescue 的 requiredBenefit 和 condition。若无法保留关键条件，原承诺保留待拍，不得用容易拍的替代场景冒充修复，另提独立方向。优先修复 repair.rescue，修复稿在 opportunity 顶层写 repairOf 对应原编号并使用新 candidateId。另提全新方向，避免全批都是修订。按失败类型合并处理 repair.tasks，优先 repair.uncovered，避开 repair.avoid 中已反复使用的结果。已淘汰方向可凭新的消费动机或结果和更高评分重赛。只补现有资料能够支持的主稿，待拍储备不计数。先读本品事实和已授权库存。优先 explore 中未覆盖的表现，换生活事件和结果画面；从待拍稿提取需求，另找不依赖该承诺的可见变化。禁止把效果稿删成教程；可以换掉依赖实测的承诺，不能只换标签或删除验证。重复测试、重置、分组对读放在后台验收，正文只保留必要的可见证据，证据不够就换创意。返回顶层 contextId 和 change={action:"replenish",key,opportunities}，每个候选用全新 candidateId，按原导演协议绑定事实、来源、场景与证明。建议每个缺口探索两个备选。优先未覆盖的购买动机。full 路径允许更强的新方案挑战已有方向，仍要单独补足缺口，再从不同人群、生活事件、隐性代价或使用限制挖掘。除直接挑战外避开已有购买理由和画面组合，不改已保留稿，不靠换词换房间或虚构效果凑数。只策划，禁止生成素材。'};
}
export function reserveIdea(w,x){
  const pool=w.scouting.reserve??=[];
  if(!pool.some(i=>i.candidateId===x.candidateId))pool.push(structuredClone(x));
  pool.sort((a,b)=>b.assessment.value.score-a.assessment.value.score);
}
export function logSelection(w,rows,candidates){
  const s=w.scouting;
  s.round++;
  for(const r of rows){
    const repairOf=s.repairsPending?.find(x=>x.id===r.candidateId)?.source;
    const parent=repairOf&&s.history.find(h=>h.id===repairOf);
    if(r.reserve&&!(parent?.reserve&&r.assessment.insight.watch?.retention?.kept))
      reserveIdea(w,candidates[r.index]);
    const repair=parent?{repairOf,scoreDelta:r.assessment.value.score-parent.score,
      appealDelta:r.assessment.creative.score-parent.appeal}:null;
    s.history.push({...repair,context:r.assessment.insight.context,reason:r.assessment.path?.reason,buyerQuestion:r.assessment.insight.watch?.buyerQuestion,reserve:r.reserve,watch:r.assessment.insight.watch,kind:pathKind(r),id:r.candidateId,round:s.round,pain:r.demo.pain,benefit:r.demo.benefit,target:r.demo.target,
      replaces:r.replaces,selection:r.selectionReason,score:r.assessment.value.score,appeal:r.assessment.creative.score,frames:r.assessment.creative.frames,objection:r.assessment.insight.objection,
      reasons:[...r.reasons]});
  }
  delete s.repairsPending;
}
export function needMore(w){
  const s=w.scouting;
  const count=w.ideas.length;
  const snapshot={count,ids:w.ideas.map(x=>x.candidateId),
    paths:new Set(w.ideas.map(pathKind)).size,
    visuals:new Set(w.ideas.flatMap(x=>x.assessment?.creative?.frames||[])).size,
    quality:w.ideas.reduce((n,x)=>n+(x.assessment?.value?.score||0)+3*(x.assessment?.creative?.score||0),0)};
  const last=s.progress?.at(-1);
  const fresh=snapshot.ids.some(id=>id&&!s.progress?.some(p=>p.ids.includes(id)));
  const improved=last&&count===last.count&&['paths','visuals','quality'].some(k=>
    snapshot[k]>Math.max(...s.progress.filter(p=>p.count===count).map(p=>p[k])));
  const gained=(count>(last?.count??0)&&(!last||fresh||count>(s.best||0)))||!!improved;
  (s.progress??=[]).push({...snapshot,round:s.round,gained});
  s.best=Math.max(s.best||0,count);
  s.retained=count;
  s.stalls=gained?0:s.stalls+1;
  s.repair=corrections(s,w.ideas);
  s.progress.at(-1).repair=s.repair;
  s.state=s.stalls>=policy.stalls?'paused':'search';
  s.key=randomUUID();
  delete w.editorial;delete w.ideaVerdict;
  w.approvals={};
  const status='待拍储备 '+(s.reserve?.length||0)+' 条，主稿保留 '+count+'/'+s.target+'，还缺 '+(s.target-count)+' 条';
  return status+(s.state==='paused'?'，连续未取得进展，等待新依据':'，继续挖掘');
}
export function restoreIdeas(w,similar=(a,b)=>a===b){
  const s=w.scouting;
  let restored=false;
  for(const b of [...(s.backups||[])].reverse()){
    if(b.restored||w.ideas.length>=s.target||w.ideas.some(i=>i.candidateId===b.by))continue;
    const x=b.idea,a=x.assessment;
    if(a.blocked||checkIdeaProof(x).length||commercialGaps(a).length||viewingGap(a)||mixGap(w.ideas,x,s.target)||crowded(w.ideas,x,s.target)||
      w.ideas.some(y=>y.candidateId===x.candidateId||visualDuplicate(x,y)||
        ['pain','benefit','target'].filter(k=>similar(x.script.demo[k],y.script.demo[k])).length>=2))continue;
    w.ideas.push(structuredClone(x));
    b.restored=true;restored=true;
    const h=s.history.find(i=>i.id===x.candidateId);
    if(h){h.reasons=[];h.selection=b.by+' 退稿，恢复原稿重新盲审'}
  }
  if(restored){s.retained=w.ideas.length;delete w.ideaVerdict;w.approvals={}}
  return restored;
}
export function afterAudit(w,similar){
  const s=w.scouting,r=w.editorial;
  if(!s||r.phase!=='ideas')return;
  if(r.state==='pass'){s.state='complete';s.retained=w.ideas.length;return}
  if(r.state!=='stopped')return;
  w.ideas=w.ideas.filter((idea,i)=>{
    const result=r.results[i];
    if(!result.passed){
      const entry=s.history.find(x=>x.id===idea.candidateId);
      if(entry)entry.reasons=['编辑复审淘汰',...result.reasons,result.fix];
    }
    return result.passed;
  });
  if(restoreIdeas(w,similar)&&w.ideas.length===s.target)return 'restored';
  return needMore(w);
}
