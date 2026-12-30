import {effectOptions,effectReview} from './effect-design.mjs';
import {editorScale,proofBoard,proofGap} from './buyer-proof.mjs';
import {repairPlan} from './directing.mjs';
import {motionFact,checkIdeaProof,proofGuide,validateProof,crowded} from './creative-path.mjs';
import {afterAudit,commercialGaps} from './creative-scout.mjs';
import {contextId,criticInstructions,critique,evaluateAudience,sharedFrames} from './audience-review.mjs';
import {portfolio,productionRisk} from './campaign-plan.mjs';
import {sceneSpec,blindItems,proofShots,auditScene,draftDirector} from './director-checks.mjs';
import {concept,assertSources} from './director.mjs';
import {reviewVariants} from './production-recipe.mjs';
import {strategy} from './market-plan.mjs';
import {original} from './product-continuity.mjs';
import {requireTrialEvidence,beginTrials,resolveTrials,cleared} from './demo-feasibility.mjs';
import {demoProfile,objections,sameDemo} from './product-demo.mjs';
import {createHash} from 'node:crypto';

export const weights={hook:15,need:15,benefit:15,proof:20,scene:10,sound:10,pace:10,conversion:5};
const formats={
  comparison:['传统方法的局限','普通办法先产生合理效果，再拍仍未解决的部分','同一对象和尺度比较两种方法'],
  discovery:['隐藏的需求','通过日常动作揭示被忽略的细节','揭示前后空间连续，解决刚发现的问题'],
  mechanism:['结构用途','先看独特部件和使用对象，再揭晓如何配合','接合瞬间和实际用途都清晰可见'],
  process:['连续体验','先给短暂结果预告，再完整展示过程','保留连续动作和边界，结果不得抢先发生'],
  result:['结果验证','让观众先看到差异，再演示结果如何得到','同一对象延续开场的对照关系'],
  routine:['使用便利','展示真实任务中的繁琐步骤','正常使用下可观察到步骤或负担减少'],
  detail:['细节选择','展示使用场合和需要取舍的细节','用尺度、质感或真实搭配支撑判断']
};
const rhythm={
  comparison:'普通办法生效 → 暴露局限 → 同机位验证产品',
  discovery:'生活动作 → 局部揭示 → 回到原处解决',
  mechanism:'部件特写 → 对位操作 → 展示实际用途',
  process:'短暂预告 → 连续操作 → 留出结果观察时间',
  result:'先给对照 → 回看关键步骤 → 返回同一对照',
  routine:'繁琐步骤 → 正常使用 → 对照省掉的步骤',
  detail:'使用环境 → 尺度细节 → 回到整体看实际搭配'
};
const order={fit:'mechanism',contrast:'comparison',experience:'routine',process:'process',detail:'detail'};
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0,24);
function check(v,m){if(!v)throw Object.assign(Error(m),{status:400})}
const norm=x=>x.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]/gu,'');
function line(x,name){
  check(typeof x==='string' && norm(x).length>=2 && x.length<=500,'请明确'+name);
  return x.trim();
}
export function variants(need,count=5){
  const first=order[need.presentation?.mode]||'comparison';
  return [...new Set([first,...Object.keys(formats)])].slice(0,count).map(format=>{
    const [reason,opening,test]=formats[format];
    const focus=['mechanism','detail'].includes(format)?need.mechanism:
      ['process','result'].includes(format)?need.proof:need.obstacle;
    return {format,reason,opening:opening+'。'+focus,test:test+'。'+need.proof};
  });
}
export function productScript(need,input,assets=[]){
  const s=input||{},format=s.format??variants(need,1)[0].format;
  check(Object.hasOwn(formats,format),'未知脚本模板');
  const [,opening,test]=formats[format];
  const refs=assets.filter(a=>a.kind==='video'&&a.role==='风格参考');
  const reference=s.reference??(refs.length?'unknown':'none');
  check(['speech','ambient','silent','none','unknown'].includes(reference)&&
    (refs.length?reference!=='none':reference==='none'),'请核对参考片声音');
  const audio=s.audio??(reference==='speech'?'voice':'ambient');
  check(['voice','native','ambient','silent'].includes(audio),'请明确声音方案');
  const script={format,reference,audio};
  if(s.scene)script.scene=sceneSpec(s.scene);
  if(s.demo)script.demo=demoProfile(s.demo);
  script.pace=line(s.pace??rhythm[format],'节奏');
  script.cta=line(s.cta??('先看清'+need.proof+'，再提示有同类需求的人查看商品'),'收尾');
  for(const [k,v] of Object.entries({opening:opening+'。'+need.obstacle,reason:need.mechanism,
    before:need.obstacle,action:need.mechanism,after:need.proof,limit:need.presentation?.risk||'保留未作用区域，避免无依据的推断',
    test:test+'。'+need.proof,emotion:'发现需求，演示后给出反馈',sound:audio==='silent'?'静音展示':audio==='ambient'?'保留真实操作声':'按关键动作分句'}))
    script[k]=line(s[k]??v,k);
  check(new Set([script.before,script.action,script.after].map(norm)).size===3,'起点、作用和结果必须区分');
  if(s.alternative)script.alternative=line(s.alternative,'替代口播的理由');
  if(s.line)script.line=line(s.line,'口播原稿');
  return script;
}
export const selectedScript=w=>w.ideas?.[w.selected]?.script||w.productScript;
export const spoken=s=>['voice','native'].includes(s?.audio);
export function scriptPrompt(s,beat,still){
  if(!s)return '';
  const intro=beat.role==='cta'?s.cta+'。':beat.role==='pain'?s.opening+'。':'';
  const result=['result','cta'].includes(beat.role);
  const goal=beat.effect?.before || (result?s.after:beat.role==='pain'?s.before:beat.evidence);
  const verify=beat.effect?.after || (result?s.test:beat.evidence);
  const d=s.demo;
  const demo=d?'演示对象：'+d.target+'。'+(!still&&beat.demoProof?'作用后核验：'+(s.scene?.path?.test==='illustration'&&s.scene.motion?s.scene.motion.change:d.destination)+'。排除：'+d.counterexample+'。':''):'';
  const limit=s.trial?'仅在以下条件演示：'+s.trial.condition+'。限制：'+s.trial.decision.limit+'。':'';
  const pitch=s.scene?.pitch;
  const m=s.scene?.path?.test==='illustration'&&s.scene.motion;
  const setup=m&&!result&&(beat.role!=='action'||beat.effect?.expected==='stable');
  const direction=!pitch||still||setup?'':beat.role==='action'?'叙事转折：'+pitch.turn+'。':
    beat.role==='result'?'收尾核验：'+pitch.payoff+'。':'';
  const motion=!m?'':'操作示意，非实测。'+
    (setup||still&&!result?'固定参照和未作用状态。'+(beat.effect?.before||s.scene.baseline||s.before):
      result?'保留同一参照，展示接触后的变化和去向，不重复起始动作。'+[m.change,m.trace].join('；'):
      '同框看清接触点，接触后才改变，辅助动作前先留出产品独立收益。'+[m.contact,m.change,m.trace].join('；'))+
    '。'+m.limit+'。不得提前变化。';
  const frame=!still&&s.scene&&['action','result'].includes(beat.role)&&effectOptions(d?.operation,!setup&&m?.operation);
  const composition=frame?frame.amplify+'。':'';
  return composition+motion+limit+demo+intro+direction+'本条脚本依据：'+goal+'。'+s.limit+'。'+(still?'只展示本镜起点。':'验收：'+verify+'。');
}
export function similar(a,b){
  const x=norm(a),y=norm(b);
  if(x===y)return true;
  const pairs=v=>new Set([...v].slice(1).map((c,i)=>v[i]+c));
  const A=pairs(x),B=pairs(y);
  return 2*[...A].filter(c=>B.has(c)).length/(A.size+B.size)>.78;
}
export function duplicate(a,b){
  return sameDemo(a.demo,b.demo,similar) || ['opening','reason','test'].filter(k=>similar(a[k],b[k])).length>=2 ||
    (a.format===b.format && similar(a.action,b.action) && similar(a.after,b.after));
}
export function reviewKey(plan,phase){
  const w=plan.workspace;
  const sources=plan.assets.filter(a=>['产品外观','使用说明','风格参考'].includes(a.role)).map(a=>[a.id,a.role]);
  return hash([w.brief,w.route,sources,...(w.director?[w.director]:[]),...(w.market?[w.market]:[]),phase==='ideas'?w.ideas:[selectedScript(w),w.selected,w.need,...(w.extraProof?[w.extraProof]:[]),...(plan.mix?[plan.mix]:[]),
    plan.shots.map(s=>[s.seconds,s.text,s.cue,s.beat,...(s.beat?.requiresReal?[s.asset,s.offset]:[]),s.blocking,s.lens,s.sound,s.speaker,s.cut,s.purpose,s.scene,...(s.editing?[s.editing]:[])])]]);
}
export function startReview(plan,phase,previous){
  const w=plan.workspace,key=reviewKey(plan,phase);
  const retry=previous?.phase===phase && previous.state==='revise';
  if(retry)check(key!==previous.key,'未修改被退回的内容，请调整脚本');
  w.editorial={phase,key,state:'pending',round:retry?previous.round+1:0};
  return '待独立评审'+(phase==='ideas'?'创意脚本':'分镜');
}
export function requirePass(plan,phase,index){
  assertSources(plan);
  if(phase==='draft'){
    const ws=plan.workspace;
    const errors=proofShots(ws.ideas?.[ws.selected]||{script:ws.productScript,locations:ws.locations},plan.shots,plan.assets,ws.runs,draftDirector(ws));
    check(!errors.length,errors.join('，'));
  }
  const w=plan.workspace,r=phase==='ideas'?w.ideaVerdict:w.editorial;
  const ev=r?.results?.[index];
  const item=w.ideas?.[phase==='ideas'?index:w.selected];
  if(item&&w.scouting){
    const gaps=checkIdeaProof(item);
    check(!gaps.length,gaps.join('，'));
    if(item.script?.scene?.motion?.basis)
      check(ev?.motionAsset&&motionFact(item.script,w.director)?.asset===ev.motionAsset,'附加动作依据未核对，请重新评审');
  }
  if(phase==='draft'&&ev?.passed){
    const errors=validateProof({script:selectedScript(w),locations:w.ideas?.[w.selected]?.locations||w.locations,shots:plan.shots},ev,plan.assets,w.runs,draftDirector(w));
    check(!errors.length,errors.join('，'));
  }
  if(ev?.evidenceAsset)check(plan.assets.some(a=>a.id===ev.evidenceAsset&&original(plan,a)&&a.role===ev.evidenceRole),'本品审核依据已失效，请重新评审');
  requireTrialEvidence(plan,phase==='ideas'?w.ideas?.[index]?.script:selectedScript(w));
  check(r?.phase===phase && r.state==='pass' && r.key===reviewKey(plan,phase) &&
    r.results[index]?.passed,'请先完成当前版本的独立评审');
}
export function reviewBrief(plan,blind=false){
  const w=plan.workspace,r=w.editorial;
  if(!r)return;
  const items=r.phase==='ideas'?w.ideas:[{candidateId:w.ideas?.[w.selected]?.candidateId,strategy:w.ideas?.[w.selected]?.strategy??w.strategy,script:selectedScript(w),shots:plan.shots,need:w.ideas?.[w.selected]?.need||w.need}];
  if(blind){
    const copies=blindItems(items);
    if(w.scouting)for(const copy of copies){
      const source=items.find(x=>x.candidateId===copy.candidateId);
      copy.proofBoard=proofBoard(copy.script,w.director?.guided);
      copy.effect=effectReview(copy);
      copy.buyerQuestion=source?.assessment?.insight?.watch?.buyerQuestion;
    }
    if(w.director?.version===2)copies.sort((a,b)=>hash([r.key,a.candidateId]).localeCompare(hash([r.key,b.candidateId])));
    const director=draftDirector(w);
    return {director:director?{...director,experience:undefined,uses:undefined}:undefined,market:w.market,phase:r.phase,key:r.key,items:copies,weights,round:r.round,
    sources:plan.assets.filter(a=>original(plan,a)&&['产品外观','使用说明','实拍'].includes(a.role)).map(({id,name,role,duration})=>({id,name,role,duration})),
    ...(r.disputes?{focus:r.disputes.map(d=>({id:d.id,aspect:d.type==='judgment'?'购买理由、节奏及与同组的差异':'逐项独立评分'}))}:{}),
    instructions:(w.scouting?editorScale+'分开判断单稿质量与组内重合。challenge.concern 可填 pace、purchase、overlap、evidence。事实错误或明确反例须填 veto 并说明具体依据。多稿判重复时填 distinct=false，并交 challenge.overlap={withId,segments}，标明另一稿编号、重合段 opening/action/ending 数组及 visual 中的相同收益。仅技法相同不足以判重。':'')+(r.disputes?'独立复核本组，依据当前稿逐条核实，分项说明影响购买或执行的具体问题。':'')+proofGuide+(w.consumerReview&&r.phase==='ideas'?criticInstructions:'')+'高风险动态镜头需 riskChecks 数组，逐项写 shot（从 1 开始的镜号）、plan（具体处置）、reject（否决条件）。有 scene 时必须独立填写 baselineCheck 基准复查、failureTest 否决条件，不复制脚本。独立找反例，不读取创作者评分。逐行回传 candidateId、countercheck（反例和排除依据），有本品资料时 evidenceAsset 指明依据。市场线索须填 marketCheck，台词过密须填 paceEvidence。不能判断则退回。'};
  }
  return {...r,items,weights,selection:w.demoSelection,previous:w.editorialHistory?.slice(-2).map(h=>({phase:h.phase,issues:h.results.filter(v=>!v.passed)})),alternatives:variants(items[0].need,7),
    instructions:'核对本品资料和作用结果，核查反例。独立判断 outcome，填 demoFits、outcomeVisible、noBackfire 与 outcomeEvidence。单独审片，先找否决证据。八项逐项评分。核对声音、手机可见性、因果、可行性和重复创意。不得自改脚本后直接判通过。见 docs/创作技能.md 产品脚本评审。'};
}
export function judge(items,rows,required=false,template=false){
  check(Array.isArray(rows)&&rows.length===items.length,'请逐条独立评审');
  const results=items.map(({script:s},index)=>{
    const row=rows[index],reasons=[];
    const scores={};
    for(const [k,max] of Object.entries(weights)){
      const v=row?.scores?.[k];
      check(Number.isInteger(v)&&v>=0&&v<=max,'请核对分项评分 '+k);
      scores[k]=v;
    }
    const score=Object.values(scores).reduce((a,b)=>a+b,0);
    if(score<85)reasons.push('总分不足 85');
    if(scores.proof<16)reasons.push('核心证据不足 16 分');
    for(const [key,label] of Object.entries({visible:'手机上不够明显',credible:'动作或卖点缺乏依据',feasible:'素材不可行',sync:'声音与动作脱节',distinct:'创意重复'}))
      if(row[key]!==true)reasons.push(label);
    if(s.reference==='unknown')reasons.push('先听参考片并判断口播作用');
    if(s.reference==='speech'&&!spoken(s)&&!s.alternative)reasons.push('参考依赖人声，需补口播或解释替代方式');
    if(spoken(s)&&!s.line)reasons.push('缺少口播原稿');
    if(required || s.demo){
      if(s.demo && row.outcome!==s.demo.outcome)reasons.push('独立核对的作用结果与卖点不符');
      reasons.push(...objections(s.demo,s.trial));
      if(s.trial && row.withinScope!==true)reasons.push('未核对试验条件或超出验证范围');
      if(row.demoFits!==true)reasons.push('演示对象不适合本品或使用条件未核实');
      if(row.outcomeVisible!==true)reasons.push('未交代效果去向或最终状态');
      if(row.noBackfire!==true)reasons.push('画面可能反向证明产品无效');
      if(!row.outcomeEvidence?.trim?.())reasons.push('缺少结果与反例对照依据');
    }
    if(items[index].strategy?.refs?.length && !row.marketCheck?.trim?.())
      reasons.push('请核对当地观察如何支持测试变量，不能当成功效证明');
    if(items[index].shots?.some(s=>s.editing?.warning)&&!row.paceEvidence?.trim())
      reasons.push('口播偏密，请缩句或提供实测时长依据');
    if(row.veto)reasons.push(line(row.veto,'否决原因'));
    return {index,score,scores,reasons,...(s.demo&&row.outcomeEvidence?{outcomeEvidence:line(row.outcomeEvidence,'结果依据')}:{}),evidence:line(row.evidence,'判断依据'),fix:line(row.fix,'改进方法')};
  });
  const kept=[];
  for(const r of [...results].sort((a,b)=>b.score-a.score)){
    if(r.reasons.length)continue;
    const test=items[r.index].strategy;
    const same=template?undefined:kept.find(i=>duplicate(items[i].script,items[r.index].script)||
      (test&&items[i].strategy&&similar(test.variable,items[i].strategy.variable)&&
       similar(test.audience,items[i].strategy.audience)&&test.metric===items[i].strategy.metric));
    if(same!==undefined){
      r.duplicateOf=same;
      const other=items[same];
      if(other.candidateId)r.groupMatch={withId:other.candidateId,
        segments:[['opening','opening'],['action','action'],['after','ending']]
          .filter(([field])=>items[r.index].script[field]&&other.script[field]&&similar(items[r.index].script[field],other.script[field])).map(([,name])=>name)};
      r.reasons.push('与第 '+(same+1)+' 条购买理由和证明路径重复');
    }
    else kept.push(r.index);
  }
  return results.map(r=>({...r,passed:!r.reasons.length}));
}
// Only named editorial judgements can be reconsidered. Unrecognised failures,
// explicit vetoes and evidence checks always block a numeric override.
function issueType(row){
  if(row.veto||row.challenge?.concern==='evidence'||row.scores?.proof<16)return 'hard';
  if(scoreOnly(row))return 'score';
  if(row.reasons?.length&&row.reasons.every(x=>x==='总分不足 85'||x==='创意重复'||
    (row.challenge?.decision==='rewrite'&&x.startsWith('独立反证退回，'))))return 'judgment';
  return 'hard';
}
function vote(row,context=row.context){
  const {candidateId,score,scores,reasons,passed,overlap,challenge,evidenceKey,decisionScore,veto,groupMatch}=row;
  return {candidateId,context,score,scores,reasons,passed,overlap,challenge,evidenceKey,decisionScore,veto,groupMatch,issue:issueType(row)};
}
const scoreOnly=row=>row.passed||(row.reasons?.length>0&&row.reasons.every(x=>x==='总分不足 85'));
function evidenceKey(plan,item){
  const w=plan.workspace;
  return hash([w.market,w.director?.facts,w.director?.inventory,item.locations,item.strategy,item.assessment?.insight?.watch?.buyerQuestion,
    plan.assets.map(a=>[a.id,a.role,a.md5,a.generated,a.pendingRun])]);
}
// Reviewers see the group for context. A fresh style opinion about a
// non-disputed sibling must not overturn its decision.
export function resolveScores(row,first,dispute){
  if(issueType(first)==='hard')return first;
  if(issueType(row)==='hard')return row;
  if(!dispute)return first;
  if(dispute.type==='recommendation'){
    const readings=[first.score,row.score];
    return {...row,readings,decisionScore:row.score,passed:false,
      reasons:scoreOnly(row)?['总分不足 85']:row.reasons,
      route:scoreOnly(row)?'两次评分均未达标，修订低分维度':'复核提出具体修订意见'};
  }
  const readings=[dispute.prior,first.score,row.score];
  const median=[...readings].sort((a,b)=>a-b)[1];
  const dissent=[dispute.previous,first,row].filter(x=>x&&issueType(x)==='judgment');
  const passed=median>=85&&dissent.length<2;
  // Keep a representative review consistent with the outcome, while retaining
  // every original rating separately in votes.
  const useFirst=passed?!scoreOnly(row):scoreOnly(row)&&!scoreOnly(first);
  const chosen=useFirst?first:row;
  const reasons=passed?[]:[...new Set([...(median<85?['总分不足 85']:[]),
    ...dissent.flatMap(x=>x.reasons.filter(v=>v!=='总分不足 85'))])];
  return {...chosen,readings,decisionScore:median,passed,reasons,
    route:dissent.length?(passed?'独立复核未确认原争议，按中位数通过':'复核未通过，核对评分和具体争点'):
      passed?'同稿三评中位数通过':'修订低分维度'};
}
export function reviewDisputes(history,items,results){
  return results.flatMap((row,i)=>{
    if(!row.candidateId||issueType(row)==='hard')return [];
    const last=history?.findLast(h=>h.phase==='ideas'&&h.state!=='disputed'&&
      h.results.some(x=>x.candidateId===row.candidateId));
    const old=last?.results.find(x=>x.candidateId===row.candidateId);
    if(!old||!scoreOnly(old)||issueType(old)==='hard'||
       old.evidenceKey&&old.evidenceKey!==row.evidenceKey||!last.scripts?.[old.index]||
       hash(last.scripts[old.index])!==hash(items[i].script))return [];
    const prior=old.decisionScore??old.score;
    if(old.passed===row.passed&&Math.abs(prior-row.score)<12)return [];
    return [{id:row.candidateId,prior,current:row.score,type:issueType(row),
      previous:vote(old,old.context??last.context)}];
  });
}
export function recordReview(plan,input){
  const w=plan.workspace,r=w.editorial;
  check(r?.state==='pending'&&input?.key===r.key&&r.key===reviewKey(plan,r.phase),'评审版本已变，请重新领取');
  const items=reviewBrief(plan).items;
  for(const item of items)requireTrialEvidence(plan,item.script);
  if(w.director?.version===2&&items.length>1){
    check(input.rows?.length===items.length&&new Set(input.rows.map(x=>x.candidateId)).size===items.length,'请按盲审编号逐条核对');
    input={...input,rows:items.map(item=>input.rows.find(x=>x.candidateId===item.candidateId))};
    check(input.rows.every(Boolean),'评审编号不匹配');
  }
  if(r.phase==='draft'&&w.consumerReview&&items[0]?.script?.scene?.path){
    const {author,context,critics}=w.consumerReview;
    r.context=contextId(input.contextId,[author,context,...critics,...(w.scouting?.contexts||[]),...(w.scouting?.authors||[])]);
    critics.push(r.context);
  }
  r.results=judge(items,input.rows,w.demoRequired);
  evidenceChecks(plan,items,input.rows,r.results);
  if(w.consumerReview&&r.phase==='ideas'){
    const {author,context,critics}=w.consumerReview;
    r.context=contextId(input.contextId,[author,context,...critics,...(w.scouting?.contexts||[]),...(w.scouting?.authors||[])]);
    critique(input.rows,r.results,!!w.scouting);
    if(w.scouting)for(const x of r.results){
      x.evidenceKey=evidenceKey(plan,items[x.index]);
      x.context=r.context;
      x.issue=issueType(x);
      x.votes=[vote(x)];
    }
    critics.push(r.context);
    if(w.scouting&&!r.disputes){
      const disputes=reviewDisputes(w.editorialHistory,items,r.results);
      // An editor recommending keep below threshold is a scale mismatch.
      // Two low readings settle it. A split gets one final blind reading.
      for(const x of r.results){
        if(!x.passed&&issueType(x)==='score'&&scoreOnly(x)&&x.challenge?.decision==='keep'&&
           !disputes.some(d=>d.id===x.candidateId))
          disputes.push({id:x.candidateId,type:'recommendation',current:x.score});
      }
      if(disputes.length){
        w.scouting.contexts.push(r.context);
        const first={...structuredClone(r),state:'disputed',disputes,scripts:items.map(i=>i.script)};
        w.editorialHistory=[...(w.editorialHistory||[]),first].slice(-12);
        w.editorial={phase:r.phase,key:r.key,round:r.round,state:'pending',disputes,first:r.results};
        return '同稿评分分歧，等待独立复核';
      }
    }else if(r.disputes){
      const split=[];
      const incoming=structuredClone(r.results);
      for(const [i,prior] of r.first.entries()){
        const dispute=r.disputes.find(d=>d.id===prior.candidateId);
        if(dispute?.type==='recommendation'&&r.results[i].passed){
          split.push({id:prior.candidateId,prior:prior.score,current:r.results[i].score,previous:vote(prior)});
        }else{
          const current=r.results[i],decision=resolveScores(current,prior,dispute);
          r.results[i]={...decision,issue:issueType(decision),
            votes:[dispute?.previous,...(prior.votes??[vote(prior)]),vote(current)].filter(Boolean),
            resolution:issueType(decision)==='hard'?'硬性否决':dispute?decision.route:prior.resolution||'保留非争议稿原结论'};
        }
      }
      if(split.length){
        w.scouting.contexts.push(r.context);
        const second={phase:r.phase,key:r.key,round:r.round,context:r.context,state:'disputed',
          results:incoming,disputes:split,scripts:items.map(i=>i.script)};
        w.editorialHistory=[...(w.editorialHistory||[]),second].slice(-12);
        w.editorial={phase:r.phase,key:r.key,round:r.round,state:'pending',disputes:split,first:r.results};
        return '保留建议和分数跨线，等待第三次独立裁决';
      }
      delete r.first;
    }
  }
  const failed=r.results.some(a=>!a.passed);
  r.state=failed?(r.round>=2?'stopped':'revise'):'pass';
  if(w.scouting&&r.phase==='ideas'&&failed)r.repairs=repairPlan(items,r.results);
  if(r.phase==='ideas')w.ideaVerdict=structuredClone(r);
  w.editorialHistory=[...(w.editorialHistory||[]),{...structuredClone(r),scripts:items.map(i=>i.script)}].slice(-12);
  if(w.scouting&&r.phase==='ideas'){
    w.scouting.contexts.push(r.context);
    const stage=afterAudit(w,similar);
    if(stage){w.campaign=portfolio(w.ideas);return stage==='restored'?startReview(plan,'ideas'):stage}
  }
  if(!failed&&r.phase==='ideas'&&items.some(i=>i.assessment?.blocked))
    return '脚本通过，部分方向待补实拍';
  return failed?(r.state==='revise'?'评审退回，待修订':'已退回两轮，请更换方法'):r.phase==='ideas'?'脚本通过，待选择':'分镜通过，待确认';
}
function evidenceChecks(plan,items,rows,results){
  const sources=plan.assets.filter(a=>original(plan,a)&&['产品外观','使用说明','实拍'].includes(a.role));
  const checks=new Set();
  const auditKeys=new Set();
  for(const result of results){
    const item=items[result.index],row=rows[result.index];
    const issues=auditScene(item,row,plan.assets);
    if(!item.shots)issues.push(...checkIdeaProof(item));
    const gap=proofGap(item.assessment?.insight?.watch);
    if(gap)issues.push(gap);
    if(item.script?.scene&&item.shots){
      if(row.riskChecks!==undefined)check(Array.isArray(row.riskChecks)&&row.riskChecks.length<=item.shots.length,'请逐镜核对高难度动作');
      for(const [i,shot] of item.shots.entries()){
        if(shot.asset||shot.beat?.requiresReal||shot.beat?.motion===false||
          item.assessment?.real&&['action','result'].includes(shot.beat?.role))continue;
        const risk=productionRisk(item.script,shot,plan.workspace.director?.experience);
        if(risk.level==='高'&&(!Array.isArray(row.riskChecks)||!row.riskChecks.some(c=>c?.shot===i+1&&typeof c.plan==='string'&&
           c.plan.trim().length>=6&&c.plan.length<=300&&c.plan!==risk.mitigation&&typeof c.reject==='string'&&
           c.reject.trim().length>=4&&c.reject.length<=300&&c.reject!==c.plan)))
          issues.push('第 '+(i+1)+' 镜难度高，请拆动作、换实拍或独立核对风险处理与否决条件');
      }
      if(Array.isArray(row.riskChecks))result.riskChecks=row.riskChecks.map(c=>({shot:c?.shot,plan:c?.plan,reject:c?.reject}));
    }
    if(item.shots){
      const w=plan.workspace,director=draftDirector(w);
      const current={...item,locations:item.locations||w.ideas?.[w.selected]?.locations||w.locations};
      const errors=proofShots(current,item.shots,plan.assets,w.runs,director);
      issues.push(...errors);
      if(item.script?.scene?.path&&(!errors.length||row.validation?.verdict==='fail')){
        issues.push(...validateProof(current,row,plan.assets,w.runs,director));
        if(!issues.length)result.validation=structuredClone(row.validation);
      }
    }
    if(issues.length){
      result.reasons.push(...issues);result.passed=false;result.route='核对原始证据与可生产性';
    }
    if(item.script?.scene){
      const auditKey=[row.baselineCheck,row.failureTest].map(x=>norm(String(x??''))).join('|');
      if(auditKeys.has(auditKey)){
        result.passed=false;
        result.reasons.push('不得跨创意复用同一组基准与否决判断');
      }
      auditKeys.add(auditKey);
      result.baselineCheck=row.baselineCheck;
      result.failureTest=row.failureTest;
    }
    const cid=item.candidateId;
    if(!cid)continue;
    check(row.candidateId===cid,'审核结论与候选编号不匹配');
    result.candidateId=cid;
    if(plan.workspace.director&&item.script.demo&&['observed','documented'].includes(item.script.demo.support)){
      const facts=plan.workspace.director.facts;
      check(facts.some(f=>f.asset===row.evidenceAsset&&f.text===item.script.demo.basis),'评审须引用当前卖点绑定的本品证据');
    }
    if(item.script?.scene?.motion?.basis){
      const fact=motionFact(item.script,plan.workspace.director);
      check(fact&&fact.asset===row.motionAsset,'请另行核对附加动作对应的本品操作事实');
      result.motionAsset=fact.asset;
    }
    if(row.marketCheck)result.marketCheck=line(row.marketCheck,'本土化核验');
    result.countercheck=line(row.countercheck,'独立反例与排除依据');
    if(checks.has(result.countercheck)||[row.evidence,item.script.demo?.counterexample].includes(result.countercheck))
      result.reasons.push('请逐条独立排除反例，不能复述脚本或复制结论');
    checks.add(result.countercheck);
    if(plan.assets.length){
      const source=sources.find(a=>a.id===row.evidenceAsset);
      if(!source || (item.script.trial && source.id!==item.script.trial.decision.asset))
        result.reasons.push('请核对本品原始依据，不能以参考片或生成结果作证');
      else if(item.script.demo?.support==='observed'&&source.role!=='实拍')
        result.reasons.push('实际观察必须引用本品实拍');
      else if(item.script.demo?.support==='documented'&&source.role==='产品外观'&&
        !['display','fit'].includes(item.script.demo.operation))result.reasons.push('外观不能单独证明使用效果');
      else {result.evidenceAsset=source.id;result.evidenceRole=source.role}
    }
    result.passed=!result.reasons.length;
    if(!result.passed)result.route=!row.credible||!row.demoFits?'产品与适用条件':!row.feasible?'更换制作方式':!row.sync?'口播与动作对齐':!row.distinct?'重选创意':'重设计证明镜头';
  }

}

// Expand facts, never invent additional claims or change the source set.
export function expandIdeas(master,count){
  check(Number.isInteger(count)&&count>0&&count<=7&&master?.need&&typeof master.title==='string','请提供一份母稿和 1 到 7 条目标数量');
  const {need,script={}}=master;
  return variants(need,count).map(v=>{
    const {audio,reference,alternative,line,sound,before,action,after,limit}=script;
    return {...master,title:v.reason+' · '+master.title.slice(0,65),
      detail:[need.situation,v.opening,action||need.mechanism,v.test].join(' → '),
      script:{demo:script.demo,audio,reference,alternative,line,sound,before,action,after,limit,...v}};
  });
}

export function screenBatch(batch,items,assets,review){
  const last=batch.screening;
  const state={workspace:batch,assets,revision:batch.rev};
  if(last?.state==='feasibility'){
    check(!items && review?.key===last.key,'请单独核查本批试验');
    resolveTrials(state,review);
    for(const t of batch.feasibility.tests){
      if(cleared(t))last.items[t.index].script.trial={id:t.id,state:t.state,condition:t.condition,decision:t.decision};
    }
    last.state=batch.director?.semanticReview?'audience':'pending';
    last.key=hash([last.items,batch.feasibility.tests]);
    return;
  }
  if(last?.state==='audience'){
    check(!items,'消费者评估不得同时改稿');
    contextId(review?.contextId,batch.reviewContexts||[]);
    const scored=evaluateAudience(last,review,batch.market);
    for(const item of scored){
      const original=batch.items.find(x=>x.no===item.no)?.waitingProof?.script?.scene?.path;
      if(original)check(original.kind===item.assessment.path.kind&&original.test===item.assessment.path.test,'补拍不可改换购买理由或验证方式');
    }
    (batch.reviewContexts??=[]).push(review.contextId);
    const existing=batch.items.filter(x=>x.assessment?.insight&&!scored.some(r=>r.no===x.no));
    last.items=scored;
    last.context=review.contextId;
    last.state='pending';
    last.key=hash([last.key,scored]);
    batch.campaign=portfolio([...existing,...scored],[],!!batch.recipe&&['开场测试','口播测试'].includes(batch.variation));
    return;
  }
  if(last?.state==='pending'){
    check(!items&&review?.key===last.key,'请单独评审当前批次');
    if(batch.director?.version===2){
      check(review.rows?.length===last.items.length&&new Set(review.rows.map(r=>r.candidateId)).size===last.items.length,'请按编号独立评审');
      review={...review,rows:last.items.map(i=>review.rows.find(r=>r.candidateId===i.candidateId))};
      check(review.rows.every(Boolean),'批次审核编号不匹配');
    }
    const results=judge(last.items,review.rows,!!batch.type,!!batch.recipe);
    evidenceChecks(state,last.items,review.rows,results);
    if(last.context){
      const contexts=batch.reviewContexts??=[];
      contexts.push(contextId(review.contextId,[last.context,last.author,...contexts]));
      critique(review.rows,results);
      const prior=batch.items.filter(x=>x.assessment?.insight&&!last.items.some(r=>r.no===x.no));
      if(!batch.campaign?.controlled){
        for(const result of results.slice().sort((a,b)=>b.score-a.score)){
          if(!result.passed&&!result.reasons.every(x=>x==='实际动作和结果须绑定同条件、已核验的本品实拍区间'))continue;
          const current=last.items[result.index];
          if(commercialGaps(current.assessment).length)continue;
          if(crowded(prior,current,batch.n||batch.items.length)){
            result.passed=false;result.reasons.push('购买路径集中，重新挖掘其他说服方式');continue;
          }
          const collision=prior.find(x=>sharedFrames(x,current)>=2);
          if(collision){
            result.passed=false;
            result.reasons.push('与第 '+collision.no+' 条至少两段画面同构，请重做开头或证明动作');
          }else prior.push(current);
        }
      }
    }
    for(const r of results){
      const gaps=commercialGaps(last.items[r.index].assessment);
      if(gaps.length){
        r.passed=false;r.reasons.push(...gaps);
        r.fix='另找人群、生活触发和购买理由，放弃原弱方向，重新送消费者评估';
      }
      const old=!batch.recipe&&batch.items.find(x=>x.id&&x.script&&duplicate(x.script,last.items[r.index].script));
      if(old){r.passed=false;r.reasons.push('与已完成的第 '+old.no+' 条重复')}
    }
    if(batch.recipe)reviewVariants(batch,last.items,assets,results);
    batch.screeningHistory=[...(batch.screeningHistory||[]),{key:last.key,results}].slice(-12);
    // Missing source material cannot be solved by repeatedly rewriting the same draft.
    for(const r of results){
      const item=last.items[r.index];
      if(!r.passed&&item.assessment?.request&&r.reasons.length&&r.reasons.every(reason=>reason==='实际动作和结果须绑定同条件、已核验的本品实拍区间'))
        r.awaitingProof=true;
    }
    const unresolved=results.filter(r=>!r.passed&&!r.awaitingProof);
    const missing=unresolved.length;
    const stalled=missing<(last.missing??last.items.length)?0:(last.stalled||0)+1;
    const retry=last.context?stalled<3:last.round<2;
    if(missing&&retry){
      last.missing=missing;last.stalled=stalled;
      if(last.context)last.replenish=unresolved.filter(r=>commercialGaps(last.items[r.index].assessment).length||last.round>=2||r.reasons.some(x=>x.includes('购买路径集中')))
        .map(r=>({no:last.items[r.index].no,avoid:last.items[r.index].script.demo.pain,reason:r.reasons}));
      Object.assign(last,{state:'revise',results});
      return;
    }
    delete batch.screening;
    return last.items.map((item,i)=>results[i].awaitingProof?{...item,awaitingProof:true}:results[i].passed?{...item,verdict:review.rows[i]}:
      {no:item.no,error:results[i].reasons.join('，')+'。'+results[i].fix});
  }
  check(!review,'创作和评审必须分开');
  const normalized=items.map(d=>{
    check(d && Array.isArray(d.shots)&&d.shots.length && d.shots.length<=100,'请提交可审核的分镜');
    const i=last?.items.findIndex(x=>x.no===d.no);
    if(i>=0&&(last.results[i].passed||last.results[i].awaitingProof))return last.items[i];
    const target=batch.items.find(x=>x.no===d.no);
    const need=batch.groups[target.group].need;
    if(batch.director)d=concept({...d,locations:batch.groups[target.group].locations},batch.director,batch.market);
    const script=productScript(need,d.script,assets);
    if(target.waitingProof){
      const original=target.waitingProof.script;
      if(original.scene?.path)script.scene.path=original.scene.path;
      check(hash([original.scene,original.demo])===hash([script.scene,script.demo]),'补拍须保持原使用条件、卖点和反例');
    }
    check(i==null||i<0||hash([script,d.shots])!==hash([last.items[i].script,last.items[i].shots]),'请修改被退回的脚本或分镜');
    return {no:d.no,assessment:d.assessment,mix:d.mix,strategy:strategy(d.strategy,script.demo,batch.market,batch.groups[target.group].locations?.[0]),candidateId:batch.type?'batch-'+d.no:undefined,shots:d.shots,craft:d.craft,script,need,voice:d.voice,
      experiment:d.experiment,locations:batch.groups[target.group].locations};
  });
  if(!batch.director?.semanticReview&&normalized.some(x=>x.assessment?.value)){
    const existing=batch.items.filter(x=>x.assessment?.value&&!normalized.some(r=>r.no===x.no));
    batch.campaign=portfolio([...existing,...normalized],[],!!batch.recipe&&['开场测试','口播测试'].includes(batch.variation));
  }
  batch.feasibility=beginTrials(state,normalized,normalized.length);
  const f=batch.feasibility;
  for(const t of f?.tests||[]){
    if(cleared(t))normalized[t.index].script.trial={id:t.id,state:t.state,condition:t.condition,decision:t.decision};
  }
  const pending=f?.tests.some(t=>t.state==='pending');
  batch.screening={pathVersion:2,missing:last?.missing,stalled:last?.stalled,state:pending?'feasibility':batch.director?.semanticReview?'audience':'pending',key:pending?f.key:hash([normalized,batch.rev,last?.round]),items:normalized,round:last?last.round+1:0,weights};
}

// Only replace deterministic collisions. Semantic vetoes require a rewrite ticket.
export function replaceDuplicates(w){
  const r=w.editorial;
  if(r?.phase!=='ideas'||r.state!=='revise')return;
  const failed=r.results.filter(x=>!x.passed);
  if(!failed.every(x=>x.duplicateOf!==undefined))return;
  if(failed.some(x=>w.ideas[x.index].script.demo))return;
  const ideas=w.ideas.slice();
  const kept=ideas.filter((_,i)=>r.results[i].passed);
  for(const {index} of failed){
    const old=ideas[index];
    const replacement=expandIdeas(old,7).find(v=>v.script.format!==old.script.format &&
      !kept.some(k=>duplicate(k.script,v.script)));
    if(!replacement)return;
    ideas[index]=replacement;
    kept.push(replacement);
  }
  return {action:'ideas',ideas,analysis:w.analysis};
}
