import {readProof,proofGap} from './buyer-proof.mjs';
import {selectedScript,requirePass} from './product-script.mjs';
import { auditEffect, effectPrompt } from './action-effect.mjs';
import { storyIssue, selectedNeed } from './product-story.mjs';
import { checkDesign, compareReference } from './reference-design.mjs';
import { visualAudit } from './visual-audit.mjs';
import { planHandling, continuity, auditHandling } from './handling.mjs';
import { styleStudy } from './shot-inputs.mjs';
// Visual observations come from the reviewing assistant. Only the comparisons are automatic.
import { createHash } from 'node:crypto';

function requireScene(ok, message) {
  if (!ok) throw Object.assign(Error(message), {status:400});
}
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,24);
function field(value, label) {
  requireScene(typeof value==='string' && value.trim() && value.length<=500, '请写明'+label+'（最多 500 字）');
  return value.trim();
}
const locks = ['place','person','product','light','layout','camera'];
const labels = {place:'地点',person:'人物或视角',product:'产品特征',light:'光线',layout:'空间关系',camera:'拍摄方式'};
const commercial = /摄影棚|影棚布光|商业布光|无缝背景|商品台座|转台摆拍|悬浮展示|产品独立摆拍|商业静物|棚拍|柔光箱|无缝白底|商品定妆|广告大片|studio lighting|seamless backdrop|product pedestal/i;
export function checkStyle(scene, positive) {
  const blur=/虚焦|虚化|浅景深|bokeh|blurred background/i.test(positive);
  const posed=/悬在|悬停|悬空|居中|悬浮|hovering|suspended/i.test(positive);
  const axial=/正看|正对镜头|轴线正|轴对称|中轴|正中央|dead cent(?:er|re)|symmetrical/i.test(positive);
  requireScene(!(scene.mode==='ugc' && blur && posed && axial),
    '虚焦背景、悬空摆放和正轴构图叠加，容易变成商品摆拍。请从实际使用者视角重新设计');

  const staged=[/奶油虚化|背景虚化|浅景深|背景散景/,/纯色背景|纯白台面|无瑕台面|无影光/,/产品居中|自然直立|单品静置|居中陈列/]
    .filter(pattern=>pattern.test(positive)).length;
  if (scene.mode==='ugc')
    requireScene(!commercial.test(positive) && staged<2,'普通用户实拍与棚拍指令冲突，请改写正向画面要求。禁用项单列在 avoid');
}
export function locations(value, required=false, assets=[]) {
  if (value==null && !required) return;
  requireScene(Array.isArray(value) && value.length && value.length<=20,'每个产品方向都要提供实际使用场景');
  return value.map(s=>{
    requireScene(s && (!s.mode || s.mode==='ugc'),'TK 带货按普通创作者实际使用来拍');
    const result={mode:'ugc'};
    for (const key of [...locks,'market','trigger','basis','avoid'])
      result[key]=field(s[key],labels[key]||key);
    const study=styleStudy(assets,s.study);
    if (study) result.study=study;
    checkDesign(study,[...locks.map(k=>result[k]),result.trigger].join('。'));
    checkStyle(result,locks.map(k=>result[k]).join(' '));
    return result;
  });
}
export function activeLocations(plan) {
  const w=plan.workspace;
  const scenes=w?.ideas?.[w.selected]?.locations || w?.locations;
  const anchor=plan.shots?.find(s=>s.trialSource);
  const source=anchor?.trialSource;
  if (!scenes || !source || source.idea!==w.selected || source.ideaKey!==w.approvals?.idea || source.location!==anchor.blocking?.location) return scenes;
  return scenes.map((place,i)=>i===source.location?source.scene:place);
}
export function blocking(s, scenes, assets=[]) {
  if (!scenes) return;
  const location=s?.location ?? 0;
  requireScene(Number.isInteger(location) && scenes[location],'分镜没有对应地点');
  const result={location, start:field(s?.start,'起始状态'), end:field(s?.end,'结束状态'),
    action:field(s?.action,'镜头动作'), transition:s?.transition ? field(s.transition,'转场原因') : ''};
  result.handling=planHandling(s.handling);
  if (s.study) result.study=styleStudy(assets,s.study);
  checkDesign(result.study||scenes[location].study,[result.start,result.end,result.action,result.handling.contact,result.handling.force].join('。'));
  checkStyle(scenes[location],[scenes[location].layout,scenes[location].camera,scenes[location].light,result.action].join(' '));
  return result;
}
function inspect(plan, film) {
  const scenes=activeLocations(plan);
  if (!scenes) return [];
  const anchors=new Map(), previous=new Map();
  const history=plan.workspace.sceneReviews || [];
  const sources=plan.assets.filter(a=>['产品外观','使用说明','风格参考'].includes(a.role));
  const demo=selectedScript(plan.workspace)?.demo;
  const context=hash([plan.workspace.brief,plan.workspace.ideas?.[plan.workspace.selected]?.title,sources,...(demo?[demo]:[])]);
  const cut=hash([film?.revision,plan.shots.map(s=>[s.uid,s.text,s.seconds,s.asset,s.offset])]);
  return plan.shots.map((shot,index)=>{
    const b=shot.blocking, location=b?.location, scene=scenes[location];
    if (!scene) return {index,uid:shot.uid,issue:'新增镜头缺少场景与动作，请补分镜'};
    const prior=previous.get(location);
    previous.set(location,b);
    let issue=continuity(prior,b)||storyIssue(plan.shots,index);
    if (index && plan.shots[index-1].blocking?.location!==location && !b.transition)
      issue='换地点需要交代转场原因';
    if (prior && prior.end!==b.start && !b.transition) issue='动作断开，上一镜结束为「'+prior.end+'」';
    try {
      if ((b.study||scene.study)?.transfer) checkDesign(b.study||scene.study,[shot.cue,shot.lens,shot.purpose].join('。'));
      checkStyle(scene,[scene.place,scene.layout,scene.light,scene.camera,b.start,b.action,b.end,shot.cue].join(' '));
    } catch (error) { issue=error.message; }
    const anchor=anchors.get(location);
    const source=shot.asset || shot.frame || shot.keyframes?.[0]?.id;
    const asset=source && plan.assets.find(a=>a.id===source);
    const available=asset && ['image','video'].includes(asset.kind) && (['实拍','可剪素材'].includes(asset.role) || (!asset.role && shot.asset));
    const neighbor=plan.shots[index+1]?.blocking;
    const link=neighbor && neighbor.location===location && !neighbor.transition
      ? [neighbor.start,neighbor.handling?.hands,neighbor.handling?.contact,neighbor.action] : null;
    const base=hash(["visual-v1",...(shot.beat?[shot.beat,selectedNeed(plan.workspace)]:[]),shot.purpose,context,scene,shot.uid,b,link,shot.cue,shot.seconds,shot.offset,asset,anchor?.key]);
    const state={index,uid:shot.uid,location,issue,anchor:anchor?.index??index,
      reference:anchor?.asset,asset:source,key:base,locked:!!shot.locked};
    const entries=history.filter(e=>e.uid===shot.uid);
    for (const stage of ['image','film']) {
      const last=entries.findLast(e=>e.stage===stage);
      const key=stage==='image'?base:hash([base,cut,state.image.last?.at]);
      const ready=stage==='image'?available && (!anchor || anchor.image.status==='pass'):
        film?.duration && state.image.status==='pass';
      state[stage]={key,last,status:issue?'blocked':!ready?'waiting':!last?'pending':last.key!==key?'stale':last.verdict};
    }
    state.deferred=!!shot.beat?.source && !shot.asset;
    if (!anchor) anchors.set(location,state);
    if (anchor && anchor.image.status!=='pass') state.reference=undefined;
    state.memory=entries.filter(e=>e.verdict==='fail').slice(-3);
    state.prompt=[scene.market,scene.person,scene.trigger,scene.place,scene.layout,scene.light,scene.camera,
      scene.product,b.start,b.action,b.end].join('。');
    state.avoid=scene.avoid;
    return state;
  });
}
export function sceneView(plan,film) {
  const scenes=activeLocations(plan);
  if (!scenes) return;
  const shots=inspect(plan,film);
  const next=shots.find(s=>s.issue || (!s.deferred && s.image.status!=='pass')) || shots.find(s=>s.film.status!=='pass');
  const pending=next && (next.image?.status==='pass'?next.film:next.image);
  const action= !shots.length ? '待设计分镜' : !next ? '本轮场景核对完成' : next.issue || (
    pending.status==='fail' ? pending.last.fix :
    pending.status==='unknown' ? '证据不足，先核对原素材或更换观察角度' :
    !next.asset ? (next.anchor===next.index?'先准备这一个代表镜头':'沿用通过的代表画面准备当前镜头') :
    pending===next.image ? '核对真实使用情境与代表画面' : !film?.duration ? '待制作预览' : '动态复核切点、动作和使用结果');
  for(const shot of shots){
    const local=plan.shots[shot.index]?.beat?.localProof;
    if(local)shot.localProof={...local,instructions:'动态审看另填 localRead={observation,causal,traced,disclosed}，记录实际观察，接触镜检查先触后动，结果镜检查去向和未作用区。成片结果镜核对可见示意标识。各判断填布尔。'};
    const focus=plan.shots[shot.index]?.beat?.proofFocus;
    if(focus)shot.proofFocus={...focus,instructions:'动态审看时独立填写 proofRead={visible,solves,observation,nextStep}。静音看产品实际贡献，记录同一参照下的变化和下一步收益。不可照抄设计预期。'};
  }
  return {locations:scenes,shots,next:next?.index,action};
}
export function requireReviewed(plan,stage,film) {
  if(stage!=='script' && selectedScript(plan.workspace||{}))requirePass(plan,'draft',0);
  for (const s of inspect(plan,film)) {
    const prefix='镜头 '+(s.index+1)+' · ';
    requireScene(!s.issue,prefix+s.issue);
    if(stage==='frames' && s.deferred) continue;
    if(stage!=='script') requireScene(s[stage==='frames'?'image':stage].status==='pass',prefix+
      (stage!=='film'?'请先核对代表画面和逐镜一致性':'请先审看当前工程并记录场景证据'));
  }
}
export function reviewScenes(plan,film,reviews) {
  requireScene(activeLocations(plan) && Array.isArray(reviews) && reviews.length && reviews.length<=100,'请先建立场景');
  const history=plan.workspace.sceneReviews??=[];
  const initial=inspect(plan,film);
  const seen=new Set();
  for(const r of reviews) {
    const shot=initial.find(s=>s.uid===r?.uid);
    requireScene(shot && !shot.issue && ['image','film'].includes(r.stage),'请先核对镜头和阶段');
    requireScene(!seen.has(r.uid),'同一镜头一次只审核一个阶段');
    seen.add(r.uid);
    const current=shot[r.stage];
    requireScene(current.status!=='waiting' && r.key===current.key,'请先核对当前版本、代表画面或实际素材');
    requireScene(['pass','fail','unknown'].includes(r.verdict),'缺少审核结论');
    const scene=activeLocations(plan)[shot.location];
    const entry={uid:r.uid,stage:r.stage,key:r.key,verdict:r.verdict,at:Date.now(),
      evidence:field(r.evidence,'实际看到的画面'),asset:shot.asset};
    if (r.stage==='film') {
      const [a,b]=Array.isArray(r.range)?r.range:[];
      const clips=(film.clips||[]).filter(c=>c.uid===r.uid && c.kind!=='sound');
      requireScene(Number.isFinite(a)&&Number.isFinite(b)&&a>=0&&a<b&&b<=film.duration &&
        (!clips.length || clips.some(c=>a<c.end && b>c.start)),'请定位当前镜头实际播放区间');
      entry.range=[a,b];
    }
    if (r.verdict==='pass') {
      requireScene(!history.some(e=>e.uid===r.uid && e.key===r.key && e.asset===shot.asset && e.rejectedByUser),
        '用户已否定此版本，请先修正实际画面');
      requireScene(!history.some(e=>e.uid===r.uid && e.key===r.key && e.asset===shot.asset && e.referenceCopy),
        '此版本已发现照搬参考设计，请先修订画面');
      const patch=r.stage==='image' && plan.workspace.runs?.findLast(j=>j.uid===r.uid && j.asset===shot.asset)?.patch;
      if (patch) {
        requireScene(r.regression?.base===patch.base,'请对照本次保留的基准图复核');
        entry.regression={base:patch.base};
        for (const k of ['scene','product','action','edge']) {
          const item=r.regression[k];
          requireScene(['ok','fail','unclear'].includes(item?.status),'请复核场景、产品、动作和接缝');
          entry.regression[k]={status:item.status,evidence:field(item.evidence,'与基准图对比的可见依据')};
          if (item.status==='unclear') entry.verdict='unknown';
        }
      }
      const target=plan.shots[shot.index];
      const study=target.blocking.study||scene.study||plan.workspace.runs?.findLast(j=>j.uid===r.uid && j.asset===shot.asset)?.inputs?.style;
      const comparison=study && compareReference(study,r.originality);
      if(comparison) {
        entry.originality=comparison.result;
        if(comparison.unknown) entry.verdict='unknown';
      }
      const dynamic=r.stage==='film' || plan.assets.find(a=>a.id===shot.asset)?.kind==='video';
      const start=target.offset||0;
      const interval=entry.range||[start,start+target.seconds];
      const audit=auditHandling(target.blocking.handling,r.handling,dynamic,interval);
      if (entry.range && audit.result.times) {
        const clips=(film.clips||[]).filter(c=>c.uid===r.uid && c.kind!=='sound');
        requireScene(!clips.length || audit.result.times.every(t=>clips.some(c=>t>=c.start && t<=c.end)),
          '观察时间必须在关联镜头内');
      }
      entry.handling=audit.result;
      const visual=visualAudit(r.visual);
      if(target.beat && dynamic){
        entry.content=field(r.content,'实际动作或结果如何证明本镜新增信息');
      }
      entry.visual=visual.result;
      if (audit.unknown || visual.unknown) entry.verdict='unknown';
      const observed=entry.observed={};
      if (r.stage==='image' && shot.anchor===shot.index) {
        const reality=r.reality;
        requireScene(reality && ['inUse','posed','unclear'].includes(reality.context) &&
          ['incidental','display','unclear'].includes(reality.framing) &&
          ['natural','staged','unclear'].includes(reality.background),
          '代表画面必须单独审查使用情境、构图和背景，不能只验产品结构');
        entry.reality={context:reality.context,framing:reality.framing,background:reality.background,
          surroundings:field(reality.surroundings,'实际可见的环境依据'),
          viewpoint:field(reality.viewpoint,'手机位置及操作可行性')};
        if ([reality.context,reality.framing,reality.background].includes('unclear')) entry.verdict='unknown';
      }
      const differences=[...audit.issues,...visual.issues];
      const demo=selectedScript(plan.workspace)?.demo;
      if(dynamic&&target.beat?.localProof){
        const local=target.beat.localProof;
        const {observation,causal,traced,disclosed}=r.localRead||{};
        entry.localRead={observation:field(observation,'局部变化的实际观察'),causal:causal===true,traced:traced===true,disclosed:disclosed===true};
        if([local.contact,local.change,local.trace].includes(observation.trim()))differences.push('请记录实际观察，不能复述设计');
        if(local.phase==='contact'&&causal!==true)differences.push('未确认先接触后变化');
        if(target.beat.demoProof){
          if(traced!==true)differences.push('未确认局部变化去向及未作用区');
          if(r.stage==='film'&&disclosed!==true)differences.push('成片缺局部示意标识');
        }
      }
      if(dynamic && demo && target.beat?.demoProof){
        if(target.beat.proofFocus){
          entry.proofRead=readProof(r.proofRead);
          const gap=proofGap(entry);
          if(gap)differences.push(gap);
        }
        if(selectedScript(plan.workspace)?.trial && r.withinScope!==true)
          differences.push('请核对试验限定的使用条件与效果范围');
        entry.demo={outcome:r.outcome,noBackfire:r.noBackfire===true,
          evidence:field(r.outcomeEvidence,'作用后的实际去向或状态，以及是否出现反例')};
        if(r.outcome!==demo.outcome || !entry.demo.noBackfire)
          differences.push('实际结果不支持演示目标，复核'+demo.destination+'，排除'+demo.counterexample);
      }
      const effect=target.beat?.effect;
      if(dynamic && effect){
        const auditResult=auditEffect(effect,r.effect);
        entry.effect=auditResult.result;
        if(auditResult.unknown) entry.verdict='unknown';
        differences.push(...auditResult.issues);
      }
      requireScene(Array.isArray(r.problems) && r.problems.every(p=>['摆拍','机位不可行','动作跳变','使用不合理','结果不可信','遮挡'].includes(p)),
        '请记录实拍合理性检查发现的问题，无异常传空数组');
      for(const [k,label] of Object.entries({scene:'场景',product:'产品',action:'动作',edge:'合成边缘'}))
        if(entry.regression?.[k].status==='fail') differences.push(label+'回归未通过');
      if(comparison?.fail) {
        entry.referenceCopy=true;
        differences.push('沿用参考布景或构图');
      }
      differences.push(...r.problems);
      if (entry.reality) {
        if (entry.reality.context==='posed') differences.push('脱离实际使用情境');
        if (entry.reality.framing==='display') differences.push('商品陈列式构图');
        if (entry.reality.background==='staged') differences.push('背景或道具刻意布置');
      }
      for (const k of [...locks,'mode']) {
        observed[k]=field(r.observed?.[k],labels[k]||'拍摄方式');
        if (observed[k]!==scene[k]) differences.push(labels[k]||'拍摄方式');
      }
      if (differences.length) {
        entry.verdict='fail';
        entry.cause='场景核对未通过 · '+differences.join('、');
        entry.fix=comparison?.fail ? '保留实际操作关系，独立设计使用环境、构图和道具，重新对照参考片复核' : visual.fixes.length ? [...visual.fixes,...(audit.issues.length?[target.blocking.handling.contact,target.blocking.handling.force]:[])].join('。') : audit.issues.length
          ? '保留已核对的场景与产品，重看接触点和受力方向。按分镜复核 '+target.blocking.handling.contact+'；'+target.blocking.handling.force+'。检查 '+differences.join('、')
          : '对照第 '+(shot.anchor+1)+' 镜与原始素材，保留合格片段，只修正'+differences.join('、');
        if(effect && dynamic) entry.fix+='。'+effectPrompt(effect);
      }
    } else if (r.verdict==='fail') {
      entry.cause=field(r.cause,'失败原因');
      entry.fix=field(r.fix,'局部纠正方法');
    }
    if (entry.verdict==='pass' && current.last && entriesNeedRecheck(history,r))
      entry.recheck=field(r.recheck,'改动及复核依据');
    if (entry.verdict==='fail' && r.stage==='image') {
      if (r.rejectedByUser===true) entry.rejectedByUser=true;
      const old=history.findLast(e=>e.uid===r.uid && e.key===r.key && e.asset===shot.asset && e.retain?.length);
      const retain=r.retain ?? old?.retain ?? [];
      requireScene(Array.isArray(retain) && retain.every(k=>['scene','product','action','contact'].includes(k)),'请核对保留项');
      const kept=new Set(retain);
      if (entry.visual?.structure.status==='ok' && entry.visual.scale.status==='ok') kept.add('product');
      if (entry.handling && ['contact','posture','force','continuity'].every(k=>entry.handling[k]==='ok') &&
          entry.handling.hands===plan.shots[shot.index].blocking.handling.hands) kept.add('action');
      if (entry.visual?.fit.status==='ok') kept.add('contact');
      if (entry.visual?.realism.status==='ok' && entry.visual.space.status==='ok' &&
          entry.reality?.context==='inUse' && entry.reality.background==='natural' && entry.reality.framing==='incidental' &&
          !r.problems.length && locks.every(k=>entry.observed[k]===scene[k])) kept.add('scene');
      if (entry.originality && Object.values(entry.originality).some(x=>x.status==='copied')) kept.delete('scene');
      for (const k of kept) if (entry.regression?.[k]?.status==='fail') kept.delete(k);
      entry.retain=[...kept];
    }
    routeRepair(history,entry);
    history.push(entry);
  }
}

function entriesNeedRecheck(history,r) {
  return history.findLast(e=>e.uid===r.uid && e.stage===r.stage && e.verdict!=='unknown')?.verdict==='fail';
}
export function productTask(plan,config={}) {
  const w=plan.workspace || {};
  return plan.assets.some(a=>['产品外观','使用说明'].includes(a.role)) ||
    /带货|挂车|种草|tiktok shop/i.test(w.brief||config.brief||'');
}

export function routeRepair(history,entry){
  if(entry.verdict==='fail'){
    const past=history.filter(x=>x.uid===entry.uid&&x.stage===entry.stage);
    const attempts=new Set(past.slice(past.findLastIndex(x=>x.verdict==='pass')+1)
      .filter(x=>x.verdict==='fail').map(x=>x.key));
    attempts.add(entry.key);
    entry.route=attempts.size>=2?'换用已有素材或重设计镜头':
      entry.demo?.noBackfire===false?'重审证明动作与结果':
      entry.retain?.length?'锁定合格区域并局部修订':'复查素材和动作设计';
    entry.strategyChange=attempts.size>=2;
  }
}
