import {sharedFrames} from './audience-review.mjs';
// Free creation only. Anonymous anchors carry no author IDs, ranks or decisions.

import {localMotion} from './creative-path.mjs';
export const directions={
  relief:'避免一项具体麻烦',control:'掌握过程或结果',comfort:'身体感受或接触方式改变',
  confidence:'消除买错或用错顾虑',social:'回应他人或社交压力',pleasure:'感官满足',routine:'改变日常习惯'
};
export const reviewGuide='watch 另交 driver（主购买动机 '+JSON.stringify(directions)+'）、effectKey（用简短中文归类产品直接造成的可见结果，不含地点、对象名称、机位和道具，相同作用沿用 anchors 命名）、scope（feature 静态辨认、gesture 仅动作、local 有操作依据的接触区局部变化、measured 实际结果或物理条件、comparison 对照）、cause（写出接触、变化及观众得到什么，至少六字）。仅由手或剪辑造成的结果不能归功产品。普通松散物随接触移动可作 local 示意；能否收集、消除、适配或保持效果属 measured。对有 motion 的 measured 另交 watch.boundary，说明哪一具体承诺超出局部示意，至少六字。若画面和台词冲突按较强承诺。feature、gesture 不能标 outcome 或 sensory。';
export function anchors(history){
  return history.filter(h=>h.watch?.effectKey).slice(-48).map(h=>({
    route:h.watch.route,resultType:h.watch.resultType,driver:h.watch.driver,effectKey:h.watch.effectKey,frames:h.frames
  }));
}
const normalize=x=>typeof x==='string'?x.normalize('NFKC').replace(/[\p{P}\s]/gu,'').toLowerCase():'';
export function readImpact(w,script,raw,allowRecheck=false){
  const fail=msg=>{throw Object.assign(Error(msg),{status:400})};
  const key=normalize(w.effectKey);
  if(!Object.hasOwn(directions,w.driver)||key.length<2||key.length>48||
     !['feature','gesture','local','measured','comparison'].includes(w.scope)||
     normalize(w.cause).length<6||w.cause.length>400||[w.change,w.moment,w.payoff].some(x=>normalize(x)===normalize(w.cause)))
    fail('请独立归类购买动机、效果类别、承诺范围，并说明产品作用因果');
  if(['feature','gesture'].includes(w.scope)&&['sensory','outcome'].includes(w.mode))
    fail('结构或握持不能算作使用结果，请复核观看回报');
  if(w.scope==='local'&&(raw?.test!=='illustration'||(!allowRecheck&&!localMotion(script))))
    fail('局部变化须有操作依据、作用范围及去向，若承诺实际功效请按 measured 复核');
  if(w.scope==='measured'&&!['physical','effect'].includes(raw?.test)||
     w.scope==='comparison'&&raw?.test!=='comparison')
    fail('独立评审的证明方法与实际承诺冲突，请核对最小承诺');
  if(script.scene?.motion&&w.scope==='measured'){
    if(normalize(w.boundary).length<6||w.boundary.length>400||normalize(w.boundary)===normalize(w.cause))
      fail('请指出超出局部示意的具体承诺，不能仅因污物或场景变化要求补拍');
    return {driver:w.driver,effectKey:key,scope:w.scope,cause:w.cause,boundary:w.boundary};
  }
  return {driver:w.driver,effectKey:key,scope:w.scope,cause:w.cause};
}
const watch=x=>x.assessment?.insight?.watch;
export function sameReturn(a,b){
  const x=watch(a),y=watch(b);
  return !!x?.effectKey&&x.effectKey===y?.effectKey&&x.driver===y.driver;
}
// Coarse visual labels describe technique. A different task also needs a
// visible, independently accepted next step. Legacy assessments stay strict.
function newBenefit(x,y){
  return x?.driver&&y?.driver&&x.effectKey&&y.effectKey&&
    (x.driver!==y.driver||x.effectKey!==y.effectKey)&&
    x.proofRead?.visible&&x.proofRead.solves&&y.proofRead?.nextStep&&
    normalize(x.proofRead.nextStep)!==normalize(y.proofRead.nextStep);
}
export function visualDuplicate(a,b){
  const n=sharedFrames(a,b);
  if(n!==2)return n>=3;
  const x=watch(a),y=watch(b);
  return !(newBenefit(x,y)&&newBenefit(y,x));
}
export function mixGap(prior,row,size){
  const w=watch(row);
  if(!w?.effectKey)return;
  if(prior.some(x=>sameReturn(x,row)))return '购买动机和可见结果相同，不能只换机位或道具';
  if(size<3)return;
  if(w.route&&prior.filter(i=>watch(i)?.route===w.route).length>=Math.ceil(size/3))
    return '相同叙事过多，换生活事件与收尾';
  if(w.resultType&&prior.filter(i=>watch(i)?.resultType===w.resultType).length>=Math.ceil(size/2))
    return '同类产品作用过多，换可见结果';
  const support=x=>['gesture','feature'].includes(watch(x)?.scope);
  if(support(row)&&prior.filter(support).length>=Math.floor(size/3))return '结构或动作辅助稿已满，需展示使用收益';
  if(['driver','effectKey'].some(k=>prior.filter(x=>watch(x)?.[k]===w[k]).length>=Math.ceil(size/3)))
    return '购买动机或可见结果集中，需更换消费者收益';
}
export function historicalMatch(a,demo,h,similar){
  if(h.reserve&&!a.blocked)return false;
  const frames=a.creative?.frames?.filter((v,i)=>v===h.frames?.[i]).length||0;
  const match=['pain','benefit','target'].filter(k=>similar(demo[k],h[k])).length;
  if(match<2&&frames<2)return false;
  if(!h.reasons?.length||h.reserve||match===3&&frames===3)return true;
  const w=a.insight?.watch,old=h.watch;
  // Older projects have mode and frames but no semantic keys. Never infer a
  // new measured claim or overwrite an old verdict during replay.
  const distinct=w?.driver&&old?.driver
    ?w.driver!==old.driver||w.effectKey!==old.effectKey
    :w?.mode&&old?.mode&&w.mode!==old.mode&&match<2;
  const stronger=a.value.score>h.score||a.value.score===h.score&&a.creative.score>h.appeal;
  // A shared visual technique cannot reserve a rejected buyer question forever.
  const newQuestion=match<=1&&!similar(demo.pain,h.pain)&&!similar(demo.benefit,h.benefit);
  if(stronger&&newQuestion&&newBenefit(w,old)&&!a.blocked&&!w.conflict&&!w.inference)return false;
  const freshProof=w?.scope==='local'&&old?.scope==='measured'&&!w.inference&&!w.conflict&&
    !a.blocked&&newQuestion&&frames<3&&a.value.score>=85&&a.creative.score>=2.5;
  return !(frames<3&&match<3&&(distinct||freshProof)&&stronger);
}
export function corrections(s,ideas){
  const used=new Set(ideas.map(i=>i.candidateId));
  const missed=s.history.filter(h=>!used.has(h.id)&&h.reasons.length);
  const recent=missed.filter(h=>h.round===s.round||h.revisions?.at(-1)?.reasons?.length||h.reasons.includes('编辑复审淘汰')).slice(-36);
  const counts=new Map();
  for(const h of s.history)if(h.watch?.effectKey)counts.set(h.watch.effectKey,(counts.get(h.watch.effectKey)||0)+1);
  const avoid=[...counts].filter(([,n])=>n>=2).map(([k])=>k);
  const uncovered=Object.keys(directions).filter(k=>!ideas.some(i=>watch(i)?.driver===k));
  const tasks=recent.map(h=>({id:h.id,problem:h.reasons,objection:h.objection,
    action:h.watch?.conflict?'复核仍有证据冲突，另选有操作依据且能展示边界的收益':
      h.watch?.owner==='external'?'把镜头停在人工收尾前，若看不出产品收益就换作用':
      h.reserve?'先核对必要使用条件。无法保留则维持待拍，另找新方向':
      h.watch?.mode==='manual'?'把讲解移到辅助镜头，补产品介入前后不同的生活结果':
      h.score<70?'从不买理由找出非本品不可的具体时刻，换消费动机':
      '换产品作用和结尾，保留有效痛点，避免重复动作'}));
  // Rank by recoverable value, not recency. One attempt per root and
  // one per repeated failure family; leave space for original directions.
  const tried=new Set(s.history.map(h=>h.repairOf).filter(Boolean));
  const families=new Set(),rescue=[];
  for(const h of [...missed].sort((a,b)=>b.score-a.score||b.appeal-a.appeal)){
    if(rescue.length>=Math.min(3,Math.max(1,(s.target||1)-ideas.length)))break;
    if(h.watch?.retention?.kept===false||!(h.score>=80&&h.appeal>=2.5)||!h.watch||tried.has(h.id)||h.repairOf||h.reasons.includes('编辑复审淘汰')||h.reasons.includes('备选'))continue;
    const family=JSON.stringify([h.watch.driver,h.watch.effectKey]);
    if(families.has(family)||ideas.some(i=>watch(i)?.driver===h.watch.driver&&watch(i)?.effectKey===h.watch.effectKey))continue;
    families.add(family);
    rescue.push({id:h.id,retain:h.pain,requiredBenefit:h.benefit,reason:h.reason,condition:h.watch.boundary,
      objection:h.objection,replace:h.watch.benefitFrame,
      proofRevision:{originalAction:h.frames?.[1],originalResult:h.frames?.[2],
        gap:h.watch.proofRead?.solves===false?h.watch.proofRead.nextStep:h.watch.boundary||h.objection,
        requirement:'保留原条件，至少改变动作或结果的证明画面。仅换首秒、房间或说法会被退回。'},
      task:h.reserve?'保留原购买问题和成立条件，仅换证明方法；仍需实证就留在待拍':
        h.watch.mode==='manual'?'保留选购疑问，改为实际生活转折，静音展示使用前后差异':
        '保留购买动机，重构首秒事件及结局，验证人工收尾前的收益',avoid:h.frames});
  }
  return {rescue,uncovered,avoid,tasks,focus:s.stalls>=2?'停止沿用反复出现的结果，从未覆盖动机反推不同作用；资料不足就保留缺口':
    s.stalls?'围绕退稿原因改换主要作用和收益，至少探索一种未覆盖动机':undefined};
}

// A stalled search must change the result or buyer need. A direct challenge
// remains possible, but cannot count as an additional concept.
export function repeatedAttempt(a,history,repair){
  const w=a.insight?.watch;
  if(!w?.effectKey||!repair?.focus||!repair.avoid.includes(w.effectKey))return false;
  const previous=history.filter(h=>h.watch?.effectKey===w.effectKey&&h.watch.driver===w.driver);
  return previous.length>0&&previous.every(h=>h.reasons.length)&&
    previous.some(h=>h.score>=a.value.score&&h.appeal>=a.creative.score);
}
