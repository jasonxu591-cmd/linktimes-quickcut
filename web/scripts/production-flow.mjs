// Both the agent and workspace use these transitions. A job is never an approval.
export function nextJob(w,action,{trial=false,review=false}={}){
  if(w.discovery&&action==='discover')return 'concepts';
  if(w.scouting?.state==='search')return 'replenish';
  if(w.scouting?.state==='paused')return;
  if(action==='replenish')action='ideas';
  if(w.audiencePending&&(trial||['ideas','feasibility','audience'].includes(action)))return 'audience';
  if(action==='audience')action='ideas';
  if(['ideas','retest'].includes(action)&&w.feasibility?.tests.some(t=>t.state==='pending'))return 'feasibility';
  if((trial||['ideas','feasibility','audience'].includes(action))&&w.pendingScripts)return 'completeIdeas';
  if((review||w.editorial?.recovery&&action==='ideas')&&w.editorial?.state==='revise')return 'rewrite';
  if((trial||review||['ideas','completeIdeas','draft','alignVoice','edit','insert','replace','undo','feasibility'].includes(action))&&w.editorial?.state==='pending')return 'editorial';
}
export function stageOf(plan,{production:p,approved={},comparison,finalReview,reviewAvailable,film,feedback,task}={}){
  const w=plan.workspace;
  const step=(phase,label,owner='助手')=>({phase,label,owner,task:task?.kind,market:(w.discovery?.market||w.market)?.status||'待核实',feedback:feedback?.length||0});
  if(p?.live)return step('receipt','核对原任务回执，禁止重复提交');
  if(w.feasibility?.tests?.some(x=>x.state==='pending'))return step('feasibility','核对可行性试验');
  if(w.discovery)return step('concepts','按购买问题与可见效果设计首轮脚本');
  if(w.scouting?.state==='search')return step('replenish','按现有资料补主稿，还缺 '+(w.scouting.target-w.scouting.retained)+' 条，待拍储备 '+(w.scouting.reserve?.length||0)+' 条');
  if(w.scouting?.state==='paused')return step('stopped','连续未增加有效创意，保留合格方向，等待新依据');
  if(w.audiencePending)return step('audience','独立评估消费者、传播与画面差异');
  if(w.pendingScripts)return step('completeIdeas','补全入围脚本');
  if(w.editorial?.state==='pending'&&w.editorial.disputes)return step('editorial','同稿评分分歧，独立复核');
  if(w.editorial?.state==='pending')return step('editorial','独立复核'+(w.editorial.phase==='draft'?'分镜':'创意'));
  if(w.editorial?.state==='stopped')return step('stopped','已达退回上限，需更换方案');
  if(w.editorial?.state==='revise'&&w.editorial.recovery)return step('rewrite','修订损失购买价值，从原稿定向重修');
  if(w.editorial?.state==='revise')return step('rewrite','保留通过项，修订退回项');
  if(!plan.shots.length){
    const choice=w.ideas?.[w.selected];
    if(approved.idea&&choice?.assessment?.blocked)
      return step('evidence','待补实拍 · '+choice.script.scene.check+'。备选 · '+choice.assessment.fallback,'用户');
    if(w.ideas?.length)return approved.idea?step('storyboard','设计分镜与声音'):step('choose','确认创意方向','用户');
    return plan.assets.length?step('research','核对产品、市场和参考依据'):step('assets','等待素材','用户');
  }
  if(reviewAvailable&&film&&comparison?.state!=='fail'){
    if(finalReview?.status==='fail')return step('repair',finalReview.fix);
    if(finalReview?.status==='pass')return step('feedback','单条通过 · 核对批次与投放反馈','工作台');
    return step('review','完整审听与剪点复核');
  }
  if(needsAlignment(plan)&&!film)return step('voice',plan.voice?'按实际配音逐句对齐并重新评审':'等待音色确认或导入独立配音');
  if(!approved.script&&p&&!film)return step('script','确认当前分镜','用户');
  if(p?.paused)return step('paused','后续制作已暂停','用户');
  if(p?.next)return step(p.phase,p.summary||'逐镜制作与审核');
  if(comparison?.state==='fail')return step('repair','处理成片对比退回项');
  if(film&&comparison&&comparison.state!=='pass')return step('comparison','复核当前工程与参考片');
  if(film)return step('confirm','确认工程后才可导出','用户');
  if(p&&approved.script&&!approved.frames)return step('frames','确认本轮画面','用户');
  if(plan.shots.some(s=>!s.asset))return step('materials','匹配素材或等待画面授权');

  return step('assemble','核对实际时间点并准备工程');
}
export function recovery(b){
  if(b.paused||!b.scope?.localOnly)return;
  if(b.items.some(x=>x.state==='排队'))return 'queue';
  if(b.items.some(x=>x.state==='待设计'&&(b.phase!=='样片'||x.sample)))return 'design';
}
export function deliveryState(verdict,blocked,passed,delivered=false){
  if(verdict==='fail'||blocked)return '需检查';
  if(verdict!=='pass')return '待审听';
  return passed?(delivered?'已交付':'可交付'):'待批审';
}

export function alignmentKey(plan){
  return JSON.stringify([plan.voice,plan.shots.map(s=>[s.uid,s.seconds,s.editing?.line,s.editing?.cue])]);
}
export function needsAlignment(plan){
  const w=plan.workspace||{},script=w.ideas?.[w.selected]?.script||w.productScript;
  return script?.audio==='voice'&&(!plan.voice||!plan.shots.some(s=>s.editing?.line)||
    plan.shots.some(s=>s.editing?.measuredVoice!==plan.voice)||plan.voiceAlignment!==alignmentKey(plan));
}

export function productionJob(p,{op,reviews,approval}={}){
  if(p?.live||p?.paused)return;
  if(approval)return approval==='script'?'pictures':'production';
  if(!['complete','reuse','use','resume','failed','patch'].includes(op)&&
    !reviews?.some(r=>['image','video'].includes(r.stage)))return;
  const row=p?.next;
  if(!row||['blocked','locked','unknown'].includes(row.status))return;
  if(['repair','failed'].includes(row.status)&&(row.attempt!==1||row.memory?.length>=2))return;
  return p.phase==='image'?'pictures':'production';
}
