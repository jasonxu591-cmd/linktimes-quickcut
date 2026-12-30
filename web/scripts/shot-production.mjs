import {productionRisk} from './campaign-plan.mjs';
import {selectRoute,directingPrompt} from './director.mjs';
import { selectedScript, scriptPrompt, requirePass } from './product-script.mjs';
import { activeRules, framing } from './selling-edit.mjs';
import { effectPrompt } from './action-effect.mjs';
import { method, selectedNeed } from './product-story.mjs';
import { adoptTrial } from './adopt-trial.mjs';
import { checkDesign } from './reference-design.mjs';
import {reserveTrial,trialView,inspectTrial} from './shot-trial.mjs';
import { handlingPrompt, planHandling } from './handling.mjs';
import { inputPolicy, productImages, styleVideos, visualDirection } from './shot-inputs.mjs';
import { randomUUID } from 'node:crypto';
import { locations, sceneView, checkStyle } from './scene-review.mjs';
import { change, check, confirmed, digest, signatures, usable } from './workspace-model.mjs';

const active = job => ['reserved','running'].includes(job.state);
const note = v => typeof v==='string' && v.trim() && v.length<=500;
const frame = shot => shot.frame || shot.keyframes?.[0]?.id;
const ref = (plan,id) => plan.assets.find(a=>a.id===id);
const labels = {
  joined:'随主镜拍摄，待动态复核',script:'待确认分镜', frames:'待确认画面', ready:'待生成', reuse:'待复用', waiting:'等待上一镜',
  reserved:'准备提交', running:'生成中', review:'待审核', repair:'需纠错', failed:'生成失败',
  pass:'审核通过', locked:'已锁定', blocked:'需检查', stale:'待复核', unknown:'证据不足'
};

function prompts(plan,scene,row) {
  const shot=plan.shots[row.index], b=shot.blocking;
  const place=scene.locations[b?.location];
  if (!place) return;
  if (row.sourceIndex>=0) return {reuse:'沿用镜头 '+(row.sourceIndex+1)+' 的素材，核对 '+shot.seconds+' 秒有效区间，无需另行生成。'};
  const common=[plan.landscape?'16:9 横屏':'9:16 竖屏',place.market,'普通用户手机随拍',
    directingPrompt(plan,shot),place.person,place.place,place.layout,place.light,visualDirection(b.study||place.study),shot.lens||place.camera,place.product,
    row.index!==scene.shots[row.index].anchor?'与本场景代表画面保持同一人物、产品和环境':''].filter(Boolean).join('。');
  const tail=row.sequence || (row.requiredSeconds>row.seconds?'另留 '+Number((row.requiredSeconds-row.seconds).toFixed(2))+' 秒连续画面供后续剪辑。':'');
  return {
    image:common+'。'+(row.goal||'')+handlingPrompt(b.handling,'image')+'仅一张静帧。起始画面为'+b.start+'。保留操作空间，产品细节清晰，画面中不叠加文字。',
    video:common+'。'+(row.motionGoal||'')+handlingPrompt(b.handling,'video')+'开头状态为'+b.start+'。在 '+shot.seconds+' 秒内完成以下动作。'+b.action+'。结束状态为'+b.end+'。'+tail,
    avoid:[place.avoid,'棚拍布光、产品变形、额外肢体、画内字幕和水印'].filter(Boolean).join('、')
  };
}
const promptText=value=>typeof value==='string' && value.trim() && value.length<=12000;

// A reservation exists before the remote request. A lost receipt must be reconciled, never retried blindly.
export function productionView(plan,scene=sceneView(plan)) {
  if (!scene?.shots.length) return;
  const w=plan.workspace;
  const script=confirmed(plan,'script'), motion=confirmed(plan,'frames');
  const phase=motion?'video':'image';
  const jobs=(w.runs||[]).filter(j=>!j.trial);
  const live=w.runs?.find(active);
  const signature=signatures(plan)[motion?'frames':'script'];
  let next;
  const rows=scene.shots.map((s,i)=>{
    const shot=plan.shots[i];
    const prev=plan.shots[i-1];
    const carry=!shot.beat && prev?.cut==='延续原画面' && prev.blocking?.location===shot.blocking?.location &&
      prev.blocking?.end===shot.blocking?.start && /字幕/.test(shot.blocking?.action);
    const reuseUid=shot.reuseUid || (carry && !shot.asset && !shot.frame ? prev.uid : w.reused?.[shot.uid]);
    const sourceIndex=reuseUid ? plan.shots.findIndex(v=>v.uid===reuseUid) : -1;
    const source=plan.shots[sourceIndex];
    const review=s.image;
    const key=digest([signature,phase,s.key,source?.asset,source?.offset,frame(source||{}),reuseUid]);
    const job=jobs.findLast(j=>j.uid===s.uid && j.phase===phase && j.key===key);
    const bound=motion?shot.asset:s.asset;
    const linked=w.outputs?.[s.uid];
    const broken=reuseUid && (!source || sourceIndex>=i ||
      (bound && (motion ? source.asset!==bound : (frame(source)||source.asset)!==bound)) ||
      (motion && bound && linked?.sourceKey!==digest([source.asset,source.offset,source.seconds])));
    const inherited=shot.trialSource && shot.trialSource.asset===s.asset && review?.status==='pass' ? shot.trialSource : undefined;
    let status=inherited && !motion?'pass':!script?'script':s.issue||broken?'blocked':
      shot.beat?.missing?'blocked':!motion && s.deferred?'joined':
      job && active(job)?job.state:job?.state==='failed'?'failed':
      !bound?(source?'reuse':'ready'):
      review.status==='fail'?'repair':review.status==='unknown'?'unknown':
      review.status==='pass'?'pass':review.status==='stale'?'stale':'review';
    if (shot.locked && ['repair','ready','reuse','failed'].includes(status)) status='locked';
    const row={uid:s.uid,index:i,key,phase,status,inherited,sourceIndex,asset:bound,
      frame:frame(shot),prompt:s.prompt,avoid:s.avoid,memory:s.memory,
      purpose:shot.purpose,method:method(plan,shot),beat:shot.beat,previous:i?scene.shots[i-1].asset:undefined,
      reference:s.reference,fix:shot.beat?.missing||job?.error||s.issue||(broken?'复用来源已变化，请核对素材和区间':review?.last?.fix),
      attempt:jobs.filter(j=>j.uid===s.uid && j.phase===phase).length,
      seconds:shot.seconds,offset:shot.offset};
    if (script && status!=='pass' && status!=='joined') {
      if (!next) next=row;
      else if (['ready','review','reuse','stale'].includes(status)) row.status='waiting';
    }
    if(!motion && bound && review.status==='pass' &&
       jobs.some(j=>j.single && j.state==='complete' && j.uid===s.uid && j.asset===bound)){
      row.status='pass';
      row.phase='video';
    }
    if(live?.single && live.uid===row.uid) {
      row.phase='video';
      row.status=live.state;
    }
    return row;
  });
  // Ask for enough usable footage for the following contiguous cuts.
  for (const row of [...rows].reverse()) {
    row.requiredSeconds??=row.seconds;
    if (row.sourceIndex>=0 && row.sourceIndex<row.index) {
      const src=rows[row.sourceIndex];
      src.requiredSeconds=(src.requiredSeconds??src.seconds)+row.requiredSeconds;
    }
  }
  const scriptPlan=selectedScript(w);
  const rules=activeRules(w,w.ideas?.[w.selected] && digest(w.ideas[w.selected]));
  const guidance=uid=>rules.filter(r=>r.generate && (!r.uids?.length||r.uids.includes(uid)))
    .map(r=>r.generate+'。').join('');
  for (const row of rows) {
    if(row.beat){
      const need=selectedNeed(w);
      const chain=plan.shots.filter(s=>s.beat?.source===row.uid);
      const goal=row.beat.role==='pain'?need?.obstacle:row.beat.role==='result'?need?.proof:need?.mechanism;
      row.goal=row.beat.motion?'只呈现动作起点：'+plan.shots[row.index].blocking.start+'。':
        '本镜'+row.beat.label+'，重点是'+row.beat.insight+'。可见依据为'+row.beat.evidence+'。';
      row.viewerGoal=goal;
      row.goal+=scriptPrompt(scriptPlan,row.beat,true)+guidance(row.uid)+framing(row.beat,true)+effectPrompt(row.beat.effect,true);
      if(row.beat.motion) row.motionGoal=scriptPrompt(scriptPlan,row.beat,false)+guidance(row.uid)+framing(row.beat)+effectPrompt(row.beat.effect)+'本镜'+row.beat.label+'，需要看清'+row.beat.evidence+'。';
      if(chain.length) row.sequence='同一机位连续拍摄，总计 '+row.requiredSeconds+' 秒。'+chain.map(s=>
        (s.beat.reference?.adapt||'')+'接下来 '+s.seconds+' 秒，'+s.blocking.action+'，结束于'+s.blocking.end+'。需要看清'+s.beat.evidence+'。'+scriptPrompt(scriptPlan,s.beat,false)+guidance(s.uid)+framing(s.beat)+effectPrompt(s.beat.effect)+handlingPrompt(s.blocking.handling,'video')).join('');
    }
    row.route=selectRoute(plan,plan.shots[row.index]);
    row.draft=prompts(plan,scene,row);
    if(row.beat && !row.beat.motion && row.draft) delete row.draft.video;
    const location=scene.locations[plan.shots[row.index].blocking?.location];
    row.handling=plan.shots[row.index].blocking?.handling;
    row.study=plan.shots[row.index].blocking?.study || location?.study || jobs.findLast(j=>j.uid===row.uid && j.key===row.key)?.inputs?.style;
    row.needsStudy=!!styleVideos(plan.assets).length && !row.study?.transfer;
    row.allowedImages=row.phase==='video'?[row.frame].filter(Boolean):productImages(plan.assets).map(a=>a.id);
    if (row.draft?.reuse) {
      const src=rows[row.sourceIndex];
      if (src?.draft?.image) row.draft.source={image:src.draft.image,video:src.draft.video,avoid:src.draft.avoid};
    }
    row.sent=jobs.filter(j=>j.uid===row.uid && j.taskId && j.prompt)
      .map(({phase,prompt,negative,fix,state,inputs})=>({phase,prompt,negative,fix,state,inputs}));
    const version=jobs.findLast(j=>j.uid===row.uid && j.asset===row.asset);
    row.patch=version?.patch;
    const image=scene.shots[row.index].image;
    row.retain=image?.last?.retain;
    row.base=row.patch && !w.sceneReviews?.some(r=>r.key===image?.key && r.verdict==='pass' && r.asset===row.asset)?row.patch.base:row.asset;
    row.label=row.inherited && !motion?'已沿用试帧 · 审核通过':labels[row.status];
    if (row.sourceIndex>=0) row.label+=' · 复用镜头 '+(row.sourceIndex+1);
  }
  const complete=rows.every(r=>['pass','joined'].includes(r.status));
  const latest=w.runs?.findLast(j=>j.trial && j.uid===rows[0].uid && j.key===rows[0].key);
  const trial=latest && trialView(plan,latest);
  const hidden=(w.runs||[]).filter(j=>j.asset && !(j.trial?
    (trial?.run===j.run && trial.status==='pass') || rows.some(r=>r.inherited?.run===j.run && r.inherited.asset===j.asset):
    rows.some(r=>r.uid===j.uid && r.asset===j.asset && r.status==='pass'))).map(j=>j.asset);
  const resumeAt=rows.find(r=>!['pass','joined'].includes(r.status))?.index;
  return {trial,hidden,phase,rows,resumeAt,passed:rows.filter(r=>r.status==='pass').length,
    next:live || w.productionPaused ? undefined : next, live, paused:!!w.productionPaused,
    summary:w.productionPaused?(rows[0]?.inherited && !motion?
      '首镜已沿用试帧 · '+(!script?'待确认修订分镜 · ':'')+(resumeAt!=null?'镜头 '+(resumeAt+1)+' 起暂停':'已暂停'):'已暂停后续制作'):live?
      (live.state==='running'?'生成中，沿用原任务':'已预留，先核实提交回执'):
      !script?labels.script:complete?(motion?'素材审核完成':labels.frames):'镜头 '+(next.index+1)+' · '+next.label};
}

function attach(plan,row,asset,offset,source) {
  const shot=plan.shots[row.index], a=ref(plan,asset);
  check(!shot.locked && usable(a),'锁定镜头或素材用途不允许替换');
  if (row.phase==='image') {
    check(a.kind==='image','请绑定图片关键帧');
    change(plan,{action:'sceneFrame',uid:shot.uid,asset});
    if(shot.beat && !shot.beat.motion) Object.assign(shot,{asset,offset:0});
  } else {
    check(a.kind==='video' && Number.isFinite(offset) && offset>=0 &&
      offset+shot.seconds<=a.duration+0.001,'可用视频区间不足，请调整入点或另选素材');
    check(!row.sequence || offset+row.requiredSeconds<=a.duration+.001,'连续素材不足以覆盖全部动作，请调整可用区间或分镜');
    const outputs=plan.workspace.outputs??={};
    const previous=outputs[shot.uid];
    const original=previous && previous.asset===shot.asset && previous.offset===shot.offset
      ? previous.original : {asset:shot.asset,offset:shot.offset,originalSound:shot.originalSound};
    outputs[shot.uid]={asset,offset,original,sound:!!a.hasAudio,sourceKey:source?digest([source.asset,source.offset,source.seconds]):undefined};
    Object.assign(shot,{asset,offset,originalSound:!!a.hasAudio});
  }
}

export function produce(plan,input) {
  const w=plan.workspace, view=productionView(plan);
  check(view,'请先完成带场景的分镜');
  const {op,uid}=input;
  if(selectedScript(w)&&['trial','dispatch'].includes(op))requirePass(plan,'draft',0);
  if (op==='pause' || op==='resume') {
    check(!view.live?.single || op==='pause','单镜制作期间保持后续暂停');
    w.productionPaused=op==='pause';
    return;
  }
  const runs=w.runs??=[];
  const job=runs.find(active);
  const prior=runs.findLast(j=>j.trial && j.uid===view.rows[0].uid && j.key===view.rows[0].key);
  if (!job && op==='trial') {
    check(!plan.shots[0]?.beat?.requiresReal,'实测镜头不得用独立试帧替代');
    check(view.paused,'请先暂停后续镜头');
    return reserveTrial(plan,view.rows[0],input,prior);
  }
  if (!job && op==='inspectTrial') return inspectTrial(plan,prior,input);
  if (job) {
    check(input.run===job.run && job.uid===uid,'已有制作任务，请核对原回执');
    if (op==='dispatch') {
      const row=view.rows.find(r=>r.uid===uid);
      check((job.trial||job.single?view.paused:!view.paused) && !row?.locked && job.state==='reserved' && !job.dispatched &&
        row?.key===job.key && !plan.shots[row.index].locked,'任务已派发、暂停或分镜已变化');
      const current=inputPolicy(plan,row,job.trial?job.inputs.style:row.study||job.inputs?.style,job.inputs?.ids);
      check(digest(current)===digest(job.inputs),'生成素材用途已发生变化，请重新核对');
      const script=selectedScript(w);
      if(job.phase==='video'&&script?.demo&&input.model){
        check(typeof input.model==='string'&&input.model.length<=120,'视频模型标识无效');
        job.model=input.model;
        job.signature=productionRisk(script,plan.shots[row.index]).signature;
      }
      job.dispatched=Date.now();
      return;
    }
    if (op==='submitted') {
      check(job.dispatched,'请先使用快剪受控提交入口');
      check(Array.isArray(input.refs) && digest(input.refs)===digest(job.inputs.ids),'回执中的参考素材与预检不一致');
      check(job.state==='reserved' && note(input.taskId) && !runs.some(r=>r.taskId===input.taskId),'任务回执重复或无效');
      check(promptText(input.prompt) && (!input.negative || promptText(input.negative)),'请随回执记录实际提交的提示词');
      // Preserve the real receipt even when an assistant changed the reviewed prompt.
      job.changedPrompt=job.planned!==input.prompt;
      Object.assign(job,{state:'running',taskId:input.taskId,prompt:input.prompt,negative:input.negative});
      return;
    }
    check(['failed','complete'].includes(op),'请续查原任务，不要重复提交');
    if (op==='failed') {
      check(!job.taskId || input.taskId===job.taskId,'失败回执与原任务不符');
      check(note(input.error) && input.terminal===true,'只有确认失败才可结束原任务，超时请续查');
      Object.assign(job,{state:'failed',error:input.error});
      return;
    }
    check(job.state==='running' && job.taskId===input.taskId,'请核对生成任务回执');
    const row=view.rows.find(r=>r.uid===uid);
    check(ref(plan,input.asset)?.kind===job.phase,'请先导入对应结果');
    const media=ref(plan,input.asset);
    check(!media.pendingRun || media.pendingRun===job.run,'素材属于另一生成任务');
    media.generated=true;
    delete media.pendingRun;
    job.asset=input.asset;
    if (job.changedPrompt) {
      job.state='failed';
      job.error='实际提示词与预检文本不一致，素材已保留，请核对后再使用';
      return;
    }
    if (!row || row.key!==job.key || plan.shots[row.index].locked) {
      job.state='detached';
      return;
    }
    if(job.phase==='video' && row.sequence && (input.offset??0)+row.requiredSeconds>media.duration+.001) {
      job.state='failed';
      job.error='已保留片段，但时长不足以覆盖连续动作，请重新规划区间';
      return;
    }
    if (!job.trial) attach(plan,row,input.asset,input.offset??0);
    job.state='complete';
    return;
  }
  if(selectedScript(w))requirePass(plan,'draft',0);
  const sequence=op==='reserve' && input.scope==='continuousVideo';
  const single=sequence || (op==='reserve' && input.scope==='singleVideo');
  let row=single?view.rows.find(r=>r.uid===uid):view.next;
  if(op==='reserve'&&row)check(!plan.shots[row.index]?.beat?.requiresReal,'实测镜头不可生成');
  if(single){
    const states=sceneView(plan).shots;
    const target=plan.shots[row?.index];
    const group=plan.shots.filter(s=>s.beat?.source===uid);
    if(sequence) check(row?.sequence && group.length && digest(input.shots)===digest([uid,...group.map(s=>s.uid)]) &&
      group.every((s,i)=>s===plan.shots[row.index+i+1] && !s.locked && !s.asset && s.beat.effect && !states[row.index+i+1].issue),
      '请逐一核对连续镜头的范围和动作效果');
    check(view.paused && target?.beat?.motion && target.beat.effect && !target.asset &&
      row.frame && row.frame===input.confirmedFrame && (sequence || !row.sequence) && row.sourceIndex<0 &&
      states[row.index].asset===row.frame && states[row.index].image.status==='pass' &&
      states.slice(0,row.index).every((s,i)=>s.image.status==='pass' && plan.shots[i].asset),
      '单镜动态需要暂停后续、核对本镜已确认首帧与前镜素材，不能连带生成其他镜头');
    row={...row,phase:'video',status:'ready'};
  }
  check((single || !view.paused) && row && row.uid===uid && input.key===row.key,'请先处理当前镜头并复核最新进度');
  const shot=plan.shots[row.index];
  check(!shot.locked,'不能覆盖已锁定镜头');
  if (op==='use') {
    check(row.sourceIndex<0 && ['ready','repair','failed','unknown'].includes(row.status),'当前镜头不能替换');
    attach(plan,row,input.asset,input.offset??0);
    return;
  }
  if (op==='reuse') {
    check(['reuse','repair','blocked','unknown'].includes(row.status),'请先审核已绑定的素材');
    const source=plan.shots[row.sourceIndex];
    check(source && row.sourceIndex<row.index && view.rows[row.sourceIndex].status==='pass','请先审核复用来源');
    const asset=view.phase==='video'?source.asset:frame(source)||source.asset;
    const prior=plan.shots.slice(row.sourceIndex,row.index).filter(s=>s.asset===asset && s.asset);
    const start=input.offset??Math.max(source.offset+source.seconds,...prior.map(s=>s.offset+s.seconds));
    if(shot.beat?.source) check(view.phase==='video' && Math.abs(start-(plan.shots[row.index-1].offset+plan.shots[row.index-1].seconds))<.001,'连续动作必须紧接上一段');
    check(view.phase!=='video' || !prior.some(s=>start<s.offset+s.seconds-.001 && start+shot.seconds>s.offset+.001),
      '复用区间与已用画面重叠，请选择未使用区间');
    attach(plan,row,asset,start,source);
    (w.reused??={})[shot.uid]=source.uid;
    return;
  }
  const failed=w.sceneReviews?.findLast(r=>r.uid===uid&&r.stage==='image');
  if(failed?.strategyChange && failed.verdict==='fail' && failed.asset===row.asset)
    check(['redesign','changeSource'].includes(input.strategy)&&note(input.fix)&&input.fix!==failed.fix,'连续失败，请改用已有素材或明确记录新的拍法和修改方式');
  const route=selectRoute(plan,shot);
  if(route?.mode==='redesign')check(['redesign','changeSource'].includes(input.strategy)&&note(input.fix),'重复失败，请先改拍法或换素材');
  check(!['real','verify'].includes(route?.mode),'请先核实本品实拍或关键事实');
  check(op==='reserve' && row.sourceIndex<0 && ['ready','repair','failed'].includes(row.status),'请先审核或复用现有素材');
  check(!(row.phase==='image' && row.status==='repair' && (row.patch || row.retain?.length)),'已有可保留区域，请基于原画局部修订，不可整图重抽');
  if (row.status!=='ready') check(note(input.fix),'请记录这次具体改法');
  check(!input.fix || note(input.fix),'请简述纠错方法');
  check(promptText(input.prompt),'预留前须提供最终正向提示词');
  check(!['ref','paths','files','args','firstFrame','references'].some(k=>k in input),'只接受项目素材编号 refs');
  const inputs=inputPolicy(plan,row,row.study||input.study,input.refs);
  const place=sceneView(plan).locations[plan.shots[row.index].blocking.location];
  const direction=inputs.style?[visualDirection(inputs.style),place.place,place.layout,place.light,place.camera,place.trigger]
    .filter(part=>!input.prompt.includes(part)).join('。'):'';
  const action=handlingPrompt(planHandling(row.handling),row.phase);
  const correction=row.status==='repair' ? [row.fix,input.fix].filter(Boolean).join('。') : '';
  const planned=[directingPrompt(plan,shot),direction,action,row.phase==='video'?row.motionGoal:row.goal,row.phase==='video'?row.sequence:'',correction].filter(part=>part && !input.prompt.includes(part)).concat(input.prompt).join('。');
  check(promptText(planned) && !planned.trim().startsWith('-'),'请检查完整提示词');
  checkDesign(inputs.style,planned);
  checkStyle({mode:'ugc'},planned);
  runs.push({run:randomUUID(),inputs,planned,uid,single,sequenceUids:sequence?input.shots:undefined,phase:row.phase,key:row.key,state:'reserved',strategy:input.strategy,at:Date.now(),fix:input.fix});
}

// Corrections always branch from the last usable base, never a failed patch.
export async function productionChange(dir,plan,input) {
  if (input.op==='adoptTrial') {
    const view=productionView(plan);
    const job=plan.workspace.runs?.find(j=>j.run===view?.trial?.run);
    if (job?.asset) {
      const {mediaFile}=await import('./story-media.mjs');
      const file=mediaFile(dir,job.asset);
      check(file.type.startsWith('image/'),'试帧文件不可用');
      if (job.patch) {
        const {decode}=await import('./frame-patch.mjs');
        const {createHash}=await import('node:crypto');
        check(createHash('sha256').update(await decode(file.path)).digest('hex')===job.patch.resultHash,'试帧像素与审核版本不符');
      }
    }
    return adoptTrial(plan,view,input);
  }
  if (input.op!=='patch') return produce(plan,input);
  const view=productionView(plan), w=plan.workspace;
  const row=view?.rows.find(r=>r.uid===input.uid);
  check(row && row.phase==='image' && !view.live && !plan.shots[row.index].locked,'请核对当前镜头、锁定和制作状态');
  const trial=input.scope==='trial' ? view.trial : null;
  const state=trial || row;
  check(input.key===state.key && state.uid===input.uid && (trial?
    view.paused && input.run===trial.run && trial.status==='fail':
    input.scope==='shot' && view.next===row && row.status==='repair' && row.sourceIndex<0),'仅修订当前未通过的候选画面');
  check(['scene','product','action','contact'].includes(input.target) && note(input.fix),'请说明修订对象和局部改法');
  const runs=w.runs??=[];
  const previous=runs.findLast(j=>j.uid===row.uid && j.asset===state.asset && !!j.trial===!!trial);
  const base=state.base;
  check(base && input.base===base,'请从上次保留的基准修订');
  const attempts=runs.filter(j=>j.uid===row.uid && j.patch?.base===base && j.patch.target===input.target);
  check(attempts.length<2,'同一部位已修订两次，请改用其他素材或重新核对产品与机位');
  let revised;
  if (input.redesign) {
    check(trial && input.target==='scene','独立试帧改景才能修订布景方案');
    const old=previous.trial.location;
    const source=previous.trial.shot.blocking.study||old.study;
    check(source,'请核对原参考片');
    const {layout,place,light,camera,trigger,transfer,basis}=input.redesign;
    [revised]=locations([{...old,layout,place,light,camera,trigger,basis,study:{...source,transfer}}],true,plan.assets);
    checkDesign(revised.study,previous.trial.shot.blocking.start);
  }
  const {renderPatch}=await import('./frame-patch.mjs');
  const {asset,proof}=await renderPatch(dir,plan,base,input,attempts.map(j=>j.patch.resultHash));
  const patch={base,retain:state.retain||[],donor:input.donor,target:input.target,prior:state.asset,...proof};
  const job={uid:row.uid,key:row.key,phase:'image',state:'complete',at:Date.now(),
    run:randomUUID(),asset:asset.id,patch,fix:input.fix};
  plan.assets.push(asset);
  if(trial){
    job.trial={...previous.trial,reviews:[]};
    if (revised) {
      const prior=previous.trial.shot;
      job.trial.location=revised;
      job.trial.shot={...prior,purpose:revised.trigger,blocking:{...prior.blocking,study:revised.study}};
      job.planned=[visualDirection(revised.study),revised.place,revised.layout,revised.camera,revised.light,input.fix].join('。');
      checkDesign(revised.study,job.planned);
    } else job.planned=previous.planned;
  } else attach(plan,row,asset.id,0);
  w.runs.push(job);
}
