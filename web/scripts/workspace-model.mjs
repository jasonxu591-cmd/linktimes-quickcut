import {needsDiscovery} from './creative-plan.mjs';
import {effectDesign} from './effect-design.mjs';
import {revisionLoss,repairPlan} from './directing.mjs';
import {questions} from './buyer-proof.mjs';
import {anchors,mixGap,visualDuplicate} from './free-review.mjs';
import {crowded,checkIdeaProof,localMotion} from './creative-path.mjs';
import {startScout,restoreIdeas,needMore,logSelection,reserveIdea,commercialGaps,viewingGap} from './creative-scout.mjs';
import {startAudience,evaluateAudience,contextId} from './audience-review.mjs';
import {portfolio} from './campaign-plan.mjs';
import {sceneSpec,assess,discovery,proofShots,draftDirector} from './director-checks.mjs';
import {direct,concept,proposals,readInventory} from './director.mjs';
import {marketPlan,strategy} from './market-plan.mjs';
import {setDirection,alignVoice} from './edit-direction.mjs';
import {beginTrials,resolveTrials,retryTrial,cleared,uncertain} from './demo-feasibility.mjs';
import {shortlist} from './product-demo.mjs';
import { reviewKey, similar, expandIdeas, productScript, startReview, requirePass, selectedScript, spoken } from './product-script.mjs';
import { needProfile, selectedNeed, planBeats } from './product-story.mjs';
import { sceneView, activeLocations, blocking, locations, productTask, requireReviewed } from './scene-review.mjs';
import { randomUUID, createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPlan } from './story-media.mjs';

export const roles = [
  '可剪素材',
  '实拍',
  '产品外观',
  '使用说明',
  '风格参考',
  '人物参考',
  '配音',
  '音乐',
  '音效',
  '待分类',
];
export const routes = ['auto', 'recording', 'montage', 'script', 'creative'];
export function check(ok, message = '内容无效，请刷新后重试') {
  if (!ok) throw Object.assign(new Error(message), { status: 400 });
}
export function digest(data) {
  return createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 24);
}
export function readJSON(dir, file, fallback) {
  const path = join(dir, file);
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return fallback;
  check(stat.isFile(), '文件无效');
  return JSON.parse(readFileSync(path, 'utf8'));
}
export function readWorkspace(dir) {
  const config = readJSON(dir, 'quickcut.json', { kind: 'auto', brief: '' });
  const exists = lstatSync(join(dir, 'edit-plan.json'), { throwIfNoEntry: false });
  const plan = exists
    ? loadPlan(dir)
    : { revision: -1, version: 1, shots: [], assets: [], voice: '', landscape: false };
  plan.shots.forEach((s, i) => (s.uid ??= 'original-' + i));
  plan.workspace ??= {};
  return { config, plan };
}
const valid = (s, n = 500) => typeof s === 'string' && s.length <= n && !s.includes('\0');
export const usable = (a) => a && a.kind !== 'audio' && (!a.role || ['实拍', '可剪素材'].includes(a.role));
export function signatures(plan) {
  const w = plan.workspace;
  const idea = digest([w.route, w.brief, w.ideas, w.selected,...(w.director?[w.director]:[]),...(w.market?[w.market]:[])]);
  const script = digest([
    idea,...(w.extraProof?[w.extraProof]:[]),
    plan.design,...(plan.mix?[plan.mix]:[]),
    plan.shots.map(({ uid, cue, text, seconds, lens, scene, sound, cut, speaker, blocking, purpose, reuseUid, beat, trialSource, editing }) => ({
      uid,
      cue,
      text,
      seconds,
      lens,
      scene,
      sound,
      cut,
      speaker,
      blocking, purpose, reuseUid, beat, trialSource, editing,
    })),
  ]);
  const frames = digest([
    script,
    plan.landscape,
    plan.voice,
    plan.shots.map(({ asset, offset, keyframes, frame, originalSound }) => ({
      asset,
      offset,
      keyframes,
      frame,
      originalSound,
    })),
  ]);
  return { idea, script, frames };
}
export function confirmed(plan, key) {
  const approved=plan.workspace?.approvals?.[key];
  if (approved===signatures(plan)[key]) return true;
  // Generated takes are reviewed separately. Only their exact input frames retain approval.
  if (!approved || key!=='frames' || !plan.workspace.outputs) return false;
  const shots=plan.shots.map(s=>{
    const take=plan.workspace.outputs[s.uid];
    return take && take.asset===s.asset && take.offset===s.offset && take.sound===s.originalSound
      ? {...s,...take.original,originalSound:take.original.originalSound} : s;
  });
  return approved===signatures({...plan,shots}).frames;
}
function snapshot(plan) {
  return { shots: plan.shots, ...(plan.mix?{mix:plan.mix}:{}), design: plan.design ?? null, voice: plan.voice, landscape: plan.landscape };
}
function analyze(plan,input,config,required){
  const market=marketPlan(input.market,plan.assets);
  if(required)check(market,'请先提交目标市场与本土调研记录，缺来源时明确列为假设');
  const director=direct(input.director,plan.assets,market,required);
  if(director&&config.directorVersion>=2){
    director.version=2;
    if(config.semanticReview)director.semanticReview=true;
    if(config.readMotion)director.experience=config.readMotion();
    if(input.action==='discover')director.guided=true;
    else director.discovery=discovery(director.facts);
  }
  return {market,director};
}
const sourceKey=plan=>digest([plan.workspace.brief,plan.workspace.route,
  plan.assets.map(a=>[a.id,a.role,a.md5,a.kind,a.duration,a.generated,a.pendingRun,a.instructionsOnly])]);
export function change(plan, input, config = {}, adoption) {
  const w = plan.workspace;
  let {action}=input;
  if(action==='discover'){
    check(!w.discovery&&!plan.shots.length&&!w.ideas?.length&&w.selected==null&&!w.audiencePending&&!w.scouting&&
      !w.batchChild&&!w.editorial&&!w.feasibility&&!w.pendingScripts&&config.directorVersion>=2&&config.semanticReview&&
      productTask(plan,config)&&plan.agent?.state!=='pending','仅在新品自由创作提交方案前分析使用任务');
    check(!input.opportunities&&!input.candidates&&!input.ideas,'产品分析和脚本提案分开提交');
    const target=input.variationCount;
    check(Number.isInteger(target)&&target>=1&&target<=12,'请核对期望条数');
    const analysis=analyze(plan,input,config,true);
    if(analysis.director.facts.some(f=>f.kind==='operation'))
      check(analysis.director.uses?.length,'已有操作依据，请先提出具体使用情境、阻碍、下一步和可推翻它的反例');
    const author=contextId(config.authorContext);
    w.discovery={...analysis,key:randomUUID(),author,target,sourceKey:sourceKey(plan)};
    return '产品与市场依据已核对，按实际使用任务设计创意';
  }
  const discoveryAuthor=w.discovery?.author;
  const refill=action==='replenish';
  if(refill){
    const s=w.scouting;
    check(s?.state==='search'&&s.key===input.key&&w.selected==null&&!plan.shots.length,'补充创意任务过期或已结束');
    check(Array.isArray(input.opportunities)&&input.opportunities.length&&!input.ideas&&!input.candidates,'只提交新机会，不改已保留稿');
    w.consumerAuthor=contextId(config.authorContext,[...s.contexts,...(w.consumerReview?.critics||[])]);
    const candidates=proposals(input.opportunities,w.director,w.market);
    const fixes=input.opportunities.filter(o=>o.repairOf!=null);
    check(new Set(fixes.map(o=>o.repairOf)).size===fixes.length&&
      fixes.every(o=>s.repair?.rescue?.some(r=>r.id===o.repairOf)),'仅修复本轮待修方向，每条限一次');
    s.repairsPending=fixes.map(o=>({id:o.candidateId,source:o.repairOf}));
    // Older hosts can omit the lineage. Infer it only for an unambiguous
    // retained pain and a different benefit. Never inherit the original grade.
    for(const c of candidates){
      if(s.repairsPending.some(r=>r.id===c.candidateId))continue;
      const matches=(s.repair?.rescue||[]).filter(r=>r.retain===c.script.demo.pain&&
        !s.repairsPending.some(x=>x.source===r.id)&&
        s.history.some(h=>h.id===r.id&&h.benefit!==c.script.demo.benefit));
      if(matches.length===1)s.repairsPending.push({id:c.candidateId,source:matches[0].id});
    }
    check(candidates.every(c=>c.candidateId&&!s.history.some(h=>h.id===c.candidateId)),'请为新方向使用未用过的编号');
    input={action:'ideas',candidates,variationCount:s.target-s.retained,analysis:w.analysis};
    action='ideas';
    s.state='evaluating';
  }
  const audience=action==='audience';
  const reviewing=action==='feasibility'||audience;
  if(audience){
    const pending=w.audiencePending;
    check(pending,'没有待复核的消费者判断');
    const scout=w.scouting??=startScout(pending.count);
    if(scout)contextId(input.review?.contextId,[...scout.contexts,...(scout.authors||[]),...(w.consumerReview?.critics||[]),w.consumerAuthor]);
    let candidates=evaluateAudience(pending,input.review,w.market);
    const disputed=candidates.flatMap((x,i)=>x.assessment.insight.watch?.conflict?[i]:[]);
    if(disputed.length&&!pending.recheck){
      // Only fresh, unscored inputs go to the next reviewer. Keep pool indices
      // stable for trial records and candidate IDs even after serialization.
      scout.contexts.push(input.review.contextId);
      (scout.conflicts??=[]).push({context:input.review.contextId,ids:disputed.map(i=>candidates[i].candidateId)});
      w.audiencePending={...pending,key:randomUUID(),items:disputed.map(i=>pending.items[i]),
        recheck:{pool:candidates,indices:disputed}};
      return '仅复核证据冲突稿 '+disputed.length+' 条，保留其他评分';
    }
    if(pending.recheck){
      const {pool,indices}=pending.recheck;
      const merged=pool.slice();
      indices.forEach((index,i)=>{merged[index]=candidates[i]});
      candidates=merged;
      Object.assign(scout.conflicts.at(-1),{reviewer:input.review.contextId,
        unresolved:disputed.map(i=>pending.items[i].candidateId)});
    }
    // Inventory suggests a source, never certifies a claim. Draft checks still
    // validate the actual time ranges and independent observations.
    for(const item of candidates){
      const a=item.assessment;
      if(!a.path||!a.real||!a.blocked)continue;
      const clips=w.director.inventory.filter(c=>c.real&&c.fit&&c.visible&&c.continuous&&c.range&&
        c.location===item.locations?.[0]?.place&&c.target===item.script.demo.target&&
        c.condition===item.script.scene.condition&&!w.runs?.some(r=>r.asset===c.id)&&
        plan.assets.some(x=>x.id===c.id&&x.kind==='video'&&x.role==='实拍'&&!x.generated&&!x.pendingRun&&!x.instructionsOnly));
      const roles=a.path.test==='comparison'?['pain','action','result']:['action','result'];
      if(!roles.every(role=>clips.some(c=>c.role===role)))continue;
      // Check that matching labels really cover the same causal sequence.
      // Independent clips or a reused control cannot establish performance.
      const proof=effectDesign(item,{...w.director,inventory:clips});
      if(proof&&proof.method!=='reuse'){
        a.reasons=[...new Set([...a.reasons,...proof.gaps])];
        a.status='先核对同条件原片及动作连续性';
        if(a.request)a.request.check=proof.gaps.join('，');
        continue;
      }
      a.blocked=false;
      a.status='已有同条件候选原片，待分镜实证审核';
      a.clips=clips.map(({id,range})=>({id,range}));
      delete a.request;
    }
    if(scout){
      scout.contexts.push(input.review.contextId);
      if(pending.author&&!scout.authors?.includes(pending.author))(scout.authors??=[]).push(pending.author);
    }
    w.consumerReview={context:input.review.contextId,author:pending.author,count:scout?.target??pending.count,critics:w.consumerReview?.critics||[]};
    delete w.audiencePending;
    if(pending.revision){
      check(pending.version===digest(w.ideas),'修订稿已变更，不能复用旧评分');
      const rev=pending.revision;
      if(rev.carry)candidates=[...rev.carry,...candidates];
      // Keep siblings' anonymous assessments, but defer the batch decision until
      // the single recovery attempt returns. Neither version inherits approval.
      if(rev.originals){
        const retry=new Map();
        for(const x of candidates){
          const i=rev.originals.findIndex(o=>o.candidateId===x.candidateId);
          const original=rev.originals[i],result=rev.results[i];
          if(!result||result.passed)continue;
          // Respect a rejected premise. Preserve valuable beats for a real
          // visual repair, never for a cosmetic response to an explicit veto.
          if(result.challenge?.decision!=='keep'&&original.script.action===x.script.action&&
              original.script.after===x.script.after)continue;
          const losses=revisionLoss(original,x);
          if(!losses.length)continue;
          retry.set(x.candidateId,{original,losses});
          (scout.recoveries??=[]).push({id:x.candidateId,context:x.assessment.insight.context,
            original:original.script,rejected:x.script,losses,before:original.assessment.value.score,
            after:x.assessment.value.score,appealBefore:original.assessment.creative.score,appealAfter:x.assessment.creative.score});
        }
        if(retry.size){
          w.ideas=w.ideas.map(x=>{
            const saved=retry.get(x.candidateId)?.original??candidates.find(c=>c.candidateId===x.candidateId);
            if(!saved)return x;
            for(const r of w.craft||[])if(r.idea===digest(x))r.idea=digest(saved);
            return saved;
          });
          const results=rev.results.map(r=>retry.has(r.candidateId)?
            {...r,reasons:[...r.reasons,...retry.get(r.candidateId).losses]}:{...r,frozen:true});
          delete w.ideaVerdict;
          w.editorial={phase:'ideas',round:rev.round,key:reviewKey(plan,'ideas'),state:'revise',results,
            repairs:repairPlan(w.ideas,results),recovery:{carry:candidates.filter(x=>!retry.has(x.candidateId))}};
          w.campaign=portfolio(w.ideas);
          scout.state='review';
          return '修订损失购买价值或吸引力，回到原稿定向修复一次，其他稿暂存待合审';
        }
      }
      const changed=new Map(candidates.map(x=>[x.candidateId,x]));
      const kept=w.ideas.filter(i=>!changed.has(i.candidateId));
      for(const x of candidates.slice().sort((a,b)=>b.assessment.value.score-a.assessment.value.score)){
        const a=x.assessment,entry=scout.history.find(h=>h.id===x.candidateId);
        const gaps=commercialGaps(a);
        const burden=viewingGap(a);
        if(burden)gaps.push(burden);
        if(!gaps.length&&a.blocked){
          reserveIdea(w,x);
          gaps.push('修订后需补拍，转入储备');
        }
        const mix=mixGap(kept,x,scout.target);
        if(mix)gaps.push(mix);
        if(crowded(kept,x,scout.target))gaps.push('修订后购买路径集中');
        const overlap=kept.find(y=>visualDuplicate(x,y));
        if(overlap)gaps.push('修订后与 '+overlap.candidateId+' 画面重合且未区分收益');
        (entry.revisions??=[]).push({before:entry.score,score:a.value.score,context:a.insight.context,
          batchContext:input.review.contextId,
          kind:a.path.kind,reason:a.path.reason,frames:a.creative.frames,grades:a.insight.grades,reasons:gaps});
        Object.assign(entry,{context:a.insight.context,buyerQuestion:a.insight.watch.buyerQuestion,reserve:scout.reserve?.some(i=>i.candidateId===x.candidateId),watch:a.insight.watch,appeal:a.creative.score,score:a.value.score,frames:a.creative.frames,kind:a.path.kind,objection:a.insight.objection,reasons:gaps});
        if(!gaps.length)kept.push(x);
      }
      for(const x of w.ideas){
        const current=changed.get(x.candidateId);
        if(current)for(const r of w.craft||[])if(r.idea===digest(x))r.idea=digest(current);
      }
      w.ideas=w.ideas.map(x=>changed.get(x.candidateId)||x).filter(x=>kept.includes(x));
      const restored=restoreIdeas(w,similar);
      w.campaign=portfolio(w.ideas);
      if(w.ideas.length<scout.target)return needMore(w);
      scout.state='review';
      return startReview(plan,'ideas',restored?undefined:pending.revision);
    }
    action='ideas';
    input={action,candidates,variationCount:pending.count,analysis:w.analysis};
  }
  let indices;
  const completion=action==='completeIdeas';
  if(completion){
    const pending=w.pendingScripts;
    check(pending && pending.key===input.key && Array.isArray(input.ideas) &&
      input.ideas.length===pending.items.length,'请按当前编号补全入围脚本');
    check(!w.feasibility?.tests.some(t=>t.state==='pending'),'需先完成试验');
    const ideas=pending.items.map(base=>{
      const row=input.ideas.find(x=>x.candidateId===base.candidateId);
      check(row?.detail&&row.need&&row.script&&row.locations,'请补全每条入围脚本');
      check(digest(row.script.demo)===digest(base.script.demo) &&
        row.locations[0]?.place===base.locations?.[0]?.place,'使用对象、场景或作用变化，请重新筛选');
      const test=w.feasibility?.tests.find(t=>t.index===base.poolIndex);
      if(test)check((!base.locations?.[0]?.study||digest(row.locations)===digest(base.locations))&&(!base.need||digest(row.need)===digest(base.need)),'试验条件变化，请重新筛选');
      if(base.script?.scene)check(digest(row.script.scene)===digest(base.script.scene),'使用条件变化，请重新筛选');
      return {...row,strategy:base.strategy??row.strategy,candidateId:base.candidateId};
    });
    indices=pending.items.map(x=>x.poolIndex);
    input={action:'ideas',ideas,analysis:w.analysis};
    action='ideas';
  }
  if((reviewing&&!audience) || action==='retest'){
    check(w.selected==null&&!plan.shots.length,'已有选定方案或分镜，请保留原稿另行试验');
    if(reviewing){
      resolveTrials(plan,input.review);
      const f=w.feasibility;
      action='ideas';
      input={action,candidates:f.pool,variationCount:f.count,analysis:w.analysis};
    }else{
      delete w.audiencePending;delete w.consumerReview;
      retryTrial(plan,input.id);
      delete w.pendingScripts;
      w.ideas=[];
      w.feasibility.indices=[];
      w.feasibility.shortfall=w.feasibility.count;
      delete w.editorial;
      delete w.ideaVerdict;
      return '等待复核新的试验依据';
    }
  }
  if(action==='ideas'&&!completion){
    const product=productTask(plan,config);
    // A legacy script can have a local verdict but no executable motion.
    // Reopen only inconsistent rows on explicit resubmission, never on read.
    if(w.scouting&&w.editorial?.phase==='ideas'&&w.editorial.state==='pass'&&
       !reviewing&&!refill&&Array.isArray(input.ideas)&&w.selected==null&&!plan.shots.length){
      const results=w.ideas.map((x,i)=>{
        const reasons=checkIdeaProof(x),prior=w.editorial.results[i];
        return reasons.length?{...prior,passed:false,reasons}:prior;
      });
      if(results.some(x=>!x.passed))w.editorial={...w.editorial,state:'revise',round:0,results,repairs:repairPlan(w.ideas,results)};
    }
    const retry=w.editorial?.phase==='ideas' && w.editorial.state==='revise';
    if(!retry&&!reviewing&&!refill){
      delete w.scouting;
      delete w.audiencePending;
      delete w.consumerReview;
      delete w.consumerAuthor;
      if(config.authorContext)w.consumerAuthor=contextId(config.authorContext);
      if(w.discovery||input.discoveryKey!=null){
        const d=w.discovery;
        check(d&&input.discoveryKey===d.key&&d.sourceKey===sourceKey(plan),'导演依据已变化，请重新分析');
        check(!input.market&&!input.director&&Array.isArray(input.opportunities)&&
          (input.variationCount==null||input.variationCount===d.target),'首轮须沿用导演依据和目标条数，提交 opportunities');
        w.consumerAuthor=contextId(config.authorContext);
        w.market=d.market;
        w.director=d.director;
        input={...input,variationCount:d.target};
        delete w.discovery;
      }else{
        check(!needsDiscovery(plan,config),'请先按导演待办提交 discover 核对新品使用情境');
        const required=config.directorVersion&&product&&plan.assets.some(a=>['产品外观','使用说明'].includes(a.role));
        Object.assign(w,analyze(plan,input,config,required));
      }
      if(w.director&&input.opportunities){
        check(w.market&&!input.candidates&&!input.ideas,'情境自动策划需市场信息，不能同时提交其他方案');
        input={...input,candidates:proposals(input.opportunities,w.director,w.market)};
      }
      if(w.director&&Array.isArray(input.candidates))input={...input,candidates:input.candidates.map(c=>concept(c,w.director,w.market))};
    }
    if(!retry){
      delete w.demoSelection;delete w.campaign;
      delete w.pendingScripts;
      if(!reviewing){
        delete w.feasibility;
        delete w.candidateIds;
        delete w.selectionRound;
      }
    }
    if(!retry&&!input.candidates&&Array.isArray(input.ideas)&&w.director?.version===2)
      input={...input,ideas:input.ideas.map(c=>concept(c,w.director,w.market))};
    if(!retry&&!input.candidates&&Array.isArray(input.ideas)&&(w.director?.version===2||input.ideas.some(i=>uncertain(i.script?.demo)))){
      input={...input,ideas:undefined,variationCount:input.variationCount??input.ideas.length,
        candidates:input.ideas.map(i=>({...i,rank:i.rank??[4,3,3,3]}))};
    }
    if(input.candidates!=null){
      check(!retry && !input.ideas,'修订时按已入选顺序提交 ideas，新筛选只交 candidates');
      check(Array.isArray(input.candidates)&&input.candidates.length<=36,'候选数量无效');
      const pool=input.candidates.map(c=>({...c,strategy:strategy(c.strategy,c.script?.demo,w.market,c.locations?.[0])}));
      const ids=pool.map(c=>c.candidateId??digest([c.title,c.script?.demo,c.locations?.[0]?.place]));
      check(ids.every(id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(id))&&new Set(ids).size===ids.length,'请使用不重复的候选编号');
      if(w.market)check(pool.every(c=>!c.locations?.[0]?.market||c.locations[0].market===w.market.country),'调研市场和候选地区不一致');
      if(!reviewing&&!refill)w.selectionRound=randomUUID();
      w.candidateIds=ids;
      input={...input,candidates:pool.map((c,i)=>({...c,candidateId:ids[i]}))};
      if(!reviewing&&!refill&&w.director?.semanticReview){
        w.scouting=startScout(input.variationCount);
        if(discoveryAuthor)w.scouting.authors=[discoveryAuthor];
      }
      if(!reviewing)w.feasibility=beginTrials(plan,input.candidates,input.variationCount);
      const f=w.feasibility;
      if(!audience&&w.director?.semanticReview&&!f?.tests.some(t=>t.state==='pending')){
        check(input.candidates.length>0&&input.candidates.length<=36&&Number.isInteger(input.variationCount)&&input.variationCount>=1&&input.variationCount<=12,'请核对候选及目标数量');
        check(w.selected==null&&!plan.shots.length,'已有选定方案或分镜，请保留原稿');
        w.audiencePending={...startAudience(input.candidates,input.variationCount,w.consumerAuthor),free:true,directionVersion:w.director?.guided?5:4,questions:questions(w.scouting,input.candidates),anchors:anchors(w.scouting?.history||[])};
        if(w.scouting?.retained)w.audiencePending.previousFrames=w.ideas.map(x=>x.assessment.creative.frames);
        w.analysis=input.analysis||'';
        check(valid(w.analysis,8000));
        if(!w.scouting?.retained)w.ideas=[];
        w.approvals={};
        delete w.editorial;delete w.ideaVerdict;
        return '待独立评估消费者动机与传播价值';
      }
      const selection=w.director?.semanticReview&&f?.tests.some(t=>t.state==='pending')?
        {indices:[],ideas:[],records:[]}:shortlist(input.candidates,input.variationCount,similar,f?.tests,w.scouting?.history,w.scouting?.retained?w.ideas:[],w.scouting?.repair,w.scouting?.repairsPending);
      const pending=f?.tests.some(t=>t.state==='pending');
      indices=pending?[]:selection.indices;
      if(f){
        check(w.selected==null&&!plan.shots.length,'已选定的方案不能由试验覆盖');
        f.shortfall=f.count-indices.length;
        f.indices=indices;
      }
      if(!pending&&selection.campaign)w.campaign=selection.campaign;
      w.demoSelection=selection.records.map(r=>({...r,candidateId:ids[r.index]}));
      if(audience&&w.scouting)logSelection(w,w.demoSelection,input.candidates);
      if(pending || selection.ideas.some(x=>!x.detail||!x.need||!x.locations?.length||!x.script)){
        check(w.selected==null&&!plan.shots.length&&plan.agent?.state!=='pending','已有分镜或正在匹配');
        w.analysis=input.analysis||'';
        check(valid(w.analysis,8000));
        if(!w.scouting?.retained)w.ideas=[];
        w.approvals={};
        delete w.editorial;delete w.ideaVerdict;
        if(pending)return '待可行性试验';
        const items=indices.map(i=>({...input.candidates[i],poolIndex:i}));
        w.pendingScripts={items,key:digest([w.selectionRound,items,plan.revision])};
        return '待补全入围脚本';
      }
      input={...input,ideas:selection.ideas};
    }else if(input.variationCount!=null){
      check(input.ideas?.length===1,'裂变需要一份母稿');
      check(!product || input.variationCount===1,'商品多创意请先提交不同场景的 candidates，不能只更换母稿开头');
      input={...input,ideas:expandIdeas(input.ideas[0],input.variationCount)};
    }
    if(product && !retry && input.ideas?.length>=5)
      check(w.demoSelection,'五条以上商品创意请先提交候选池和目标数量');
  }
  const editorial=!!w.editorial || !!(config.createdAt && productTask(plan,config)) || !!input.ideas?.some?.(i=>i?.script);
  const previous=w.editorial;
  const locked=i=>previous.results[i].passed||previous.results[i].frozen;
  const findAsset = (id) => plan.assets.find((a) => a.id === id);
  const index = plan.shots.findIndex((s) => s.uid === input.uid);
  const shot = plan.shots[index];
  const before = structuredClone(snapshot(plan));
  let stage = '';
  check(plan.agent?.state !== 'pending', '请先完成或取消 Agent 匹配');
  switch (action) {
    case 'brief':
      check(valid(input.brief, 8000) && routes.includes(input.route));
      delete w.audiencePending;delete w.scouting;delete w.discovery;
      if(w.brief!==input.brief&&w.pendingScripts)delete w.pendingScripts;
      if(w.brief!==input.brief)delete w.market;
      w.brief = input.brief;
      w.route = input.route;
      stage = '需求已保存，待分析';
      break;
    case 'ideas':
      check(Array.isArray(input.ideas) && input.ideas.length <= 12 && (input.ideas.length > 0 || w.feasibility || audience));
      if(editorial && productTask(plan,config))w.demoRequired=true;
      const oldIdeas=w.ideas;
      delete w.pendingScripts;
      if(w.director)input={...input,ideas:input.ideas.map(c=>concept(c,w.director,w.market))};
      w.ideas = input.ideas.map(({ title, detail, need, script, locations: settings },i) => {
        check(valid(title, 80) && title.trim() && valid(detail, 4000) && detail.trim());
        const scenes=locations(settings,productTask(plan,config),plan.assets);
        const priorId=previous?.state==='revise'&&oldIdeas?.[i]?.candidateId;
        if(priorId&&w.director?.version===2){
          const prior=oldIdeas[i];
          const revisedPitch=w.scouting&&!locked(i)&&prior.script.scene?.pitch;
          const addedMotion=w.scouting&&!locked(i)&&!prior.script.scene?.motion&&script.scene?.motion;
          if(addedMotion)check(prior.script.scene.claim==='process'&&localMotion(script)&&
            ['illustration','fact'].includes(prior.script.scene.path?.test),'新增局部变化需明确操作依据，改变用途或实测条件请重新筛选');
          const fixed=s=>({...s,...(revisedPitch?{pitch:s.pitch?.form}:{}),...(addedMotion?{motion:undefined}:{})});
          check(digest(fixed(prior.script.scene))===digest(fixed(script.scene))&&digest(prior.script.demo)===digest(script.demo)&&
            prior.locations[0].place===scenes[0].place,'修订改变使用条件或功效，请重新筛选');
        }
        const idea=scenes ? {title,detail,locations:scenes} : {title,detail};
        if(priorId)check(!input.ideas[i].candidateId||input.ideas[i].candidateId===priorId,'不可调换已评审的候选编号');
        if(priorId||indices)idea.candidateId=priorId||w.candidateIds[indices[i]];
        else if(script?.demo&&productTask(plan,config))idea.candidateId=randomUUID();
        if(productTask(plan,config)||need) idea.need=needProfile(need);
        if(editorial && idea.need)idea.script=productScript(idea.need,script,plan.assets);
        if(priorId&&w.scouting&&!locked(i)){
          const prior=oldIdeas[i].script,current=idea.script;
          const pitch=current.scene?.pitch;
          const repair=previous.repairs?.find(x=>x.id===priorId);
          if(repair?.redesign)check(current.action!==prior.action||current.after!==prior.after,
            '结构性退稿需修改实际动作或结果，不能只换口播');
          if(pitch){
            for(const [field,key] of [['opening','hook'],['action','turn'],['after','payoff']]){
              const changed=current[field]!==prior[field];
              if(changed&&pitch[key]!==prior.scene.pitch[key])
                check(current[field]===pitch[key],'修订稿与叙事摘要冲突，请统一 '+field);
              if(changed)pitch[key]=current[field];
              else if(pitch[key]!==prior.scene.pitch[key])current[field]=pitch[key];
            }
            if(current.opening!==prior.opening){
              if(current.before===prior.before)current.before=current.opening;
              if(scenes?.[0]?.trigger===prior.opening){
                scenes[0].trigger=current.opening;
                idea.locations=locations(scenes,true,plan.assets);
              }
              if(idea.need.situation===prior.opening)idea.need.situation=current.opening;
            }
            if(current.pace===prior.pace&&digest(pitch)!==digest(prior.scene.pitch))
              current.pace=[pitch.hook,pitch.turn,pitch.payoff].join(' → ');
            idea.detail=current.pace;
          }
          const m=current.scene.motion;
          const added=m&&!prior.scene.motion;
          if(added)check(m.contact===current.action&&m.change===current.after&&localMotion(current),
            '请统一新增局部变化和当前动作、收尾，实测承诺须重新筛选');
          if(m){
            if(current.action!==prior.action)m.contact=current.action;
            if(added||current.after!==prior.after){
              m.change=current.after;
              if(!added)m.trace='核对变化去向及未作用区，'+current.after;
              if(current.demo.support==='documented'){
                check(current.after.length<=300,'请将演示结局限制在300字以内');
                current.demo.destination=current.after;
                idea.need=needProfile({...idea.need,mechanism:current.action,proof:current.after});
              }
              current.scene.check='同一参照点复核接触后的变化及未作用区，'+current.after;
              if(current.test===prior.test)current.test=current.scene.check;
            }
            if(current.action!==prior.action&&idea.need.mechanism!==current.action)
              idea.need=needProfile({...idea.need,mechanism:current.action});
            current.scene=sceneSpec(current.scene);
          }
        }
        if(w.director?.version===2){
          const assessment=input.ideas[i].assessment;
          const saved=w.consumerReview&&(priorId?oldIdeas[i].assessment:w.demoSelection?.find(r=>r.candidateId===idea.candidateId)?.assessment);
          idea.assessment=saved?.path?saved:saved?.insight?{...assessment,value:saved.value,creative:saved.creative,insight:saved.insight}:assessment;
        }
        if(idea.script?.demo){
          idea.strategy=strategy(input.ideas[i].strategy??(priorId?oldIdeas[i].strategy:undefined),idea.script.demo,w.market,scenes?.[0]);
          if(priorId&&w.scouting&&!locked(i)&&idea.script.test!==oldIdeas[i].script.test)
            idea.strategy.proof=idea.script.test;
          if(w.market)check(scenes?.[0]?.market===w.market.country,'调研市场和拍摄地区不一致');
        }
        if(uncertain(idea.script?.demo)){
          const prev=previous?.state==='revise'&&oldIdeas?.[i];
          const t=indices?w.feasibility?.tests.find(x=>x.index===indices[i]):
            w.trialHistory?.findLast(x=>x.id===prev?.script?.trial?.id);
          check(cleared(t)&&digest(t.demo)===digest(idea.script.demo),'未验证方向请先进入候选试验');
          if(!indices)check(digest([prev.locations,prev.need])===digest([idea.locations,idea.need]),'使用条件已改变，请重新试验');
          idea.script.trial={id:t.id,state:t.state,condition:t.condition,decision:t.decision};
        }
        return idea;
      });
      if(w.scouting&&(audience||completion)){
        const s=w.scouting;
        const removed=new Set();
        for(const x of w.ideas){
          const row=w.demoSelection.find(r=>r.candidateId===x.candidateId);
          if(!row?.replaces)continue;
          removed.add(row.replaces);
          const previous=oldIdeas?.find(i=>i.candidateId===row.replaces);
          if(previous)(s.backups??=[]).push({idea:structuredClone(previous),by:x.candidateId});
          const entry=s.history.find(h=>h.id===row.replaces);
          if(entry)entry.reasons=[x.candidateId+' 入选，'+row.selectionReason];
        }
        w.ideas=[...(oldIdeas||[]).slice(0,s.retained).filter(x=>!removed.has(x.candidateId)),...w.ideas];
        check(w.ideas.length<=s.target,'超过目标条数');
        if(w.ideas.length<s.target){
          w.campaign=portfolio(w.ideas);
          return needMore(w);
        }
        s.state='review';s.retained=w.ideas.length;
        w.candidateIds=[...new Set(s.history.map(x=>x.id))];
      }
      if (input.route) {
        check(routes.includes(input.route));
        w.route = input.route;
      }
      check(valid(input.analysis || '', 8000));
      w.analysis = input.analysis || '';
      delete w.extraProof;
      delete w.selected;
      w.approvals = {};
      if(w.feasibility?.tests.some(t=>t.state==='pending')||!w.ideas.length){
        delete w.editorial;
        delete w.ideaVerdict;
        stage=w.feasibility?.tests.some(t=>t.state==='pending')?'待可行性试验':'暂无可入围方向，保留试验记录';
      }else if(editorial && w.ideas.every(i=>i.script)){
        if(previous?.state==='revise' && previous.phase==='ideas'){
          check(oldIdeas.length===w.ideas.length,'修订时需补齐每个被淘汰的方向');
          for(const [i,item] of oldIdeas.entries()){
            if(locked(i)) check(digest(item)===digest(w.ideas[i]),'请保留通过的方向和顺序');
            else check(digest(item.script)!==digest(w.ideas[i].script),'请重写未通过的脚本，不要只改标题');
            for(const r of w.craft||[])if(r.idea===digest(item))r.idea=digest(w.ideas[i]);
          }
        }
        if(w.ideas.some(i=>i.assessment?.value))
          w.campaign=portfolio(w.ideas,(w.demoSelection||[]).filter(r=>r.assessment?.value&&r.reasons[0]==='备选'));
        delete w.ideaVerdict;
        if(w.consumerReview&&w.campaign&&w.ideas.length<w.consumerReview.count)
          w.campaign.warnings.push('有效方向仅 '+w.ideas.length+' 条，目标 '+w.consumerReview.count+' 条，需补不同画面或需求');
        if(w.scouting&&w.consumerReview&&previous?.phase==='ideas'&&previous.state==='revise'){
          const revised=w.ideas.filter((x,i)=>!locked(i)).map(item=>{
            const x=structuredClone(item);
            delete x.script.scene.path;
            x.assessment=assess(x,w.director,w.market);
            const key=digest(item);
            item.assessment={...x.assessment,status:'修订待复评'};
            for(const r of w.craft||[])if(r.idea===key)r.idea=digest(item);
            return x;
          });
          w.campaign=portfolio(w.ideas);
          const author=contextId(config.authorContext||w.consumerAuthor,w.scouting.contexts);
          w.audiencePending={...startAudience(revised,revised.length,author),free:true,directionVersion:w.director?.guided?5:4,questions:questions(w.scouting,revised),anchors:anchors(w.scouting?.history||[]),version:digest(w.ideas),
            revision:{phase:'ideas',state:'revise',round:previous.round,key:previous.key,
              ...(previous.recovery?{carry:previous.recovery.carry}:{originals:oldIdeas,results:previous.results})},
            previousFrames:w.ideas.filter((x,i)=>locked(i)).map(x=>x.assessment.creative.frames)};
          w.scouting.state='evaluating';
          delete w.editorial;
          return '修订稿待重新评估购买动机与商业价值';
        }
        stage=startReview(plan,'ideas',previous);
      } else stage = '等你选择创意';
      break;
    case 'choose':
      check(Number.isInteger(input.index) && w.ideas?.[input.index]);
      if(w.ideas[input.index].script)requirePass(plan,'ideas',input.index);
      if (w.selected === input.index && confirmed(plan, 'idea')) break;
      delete w.extraProof;
      w.selected = input.index;
      w.approvals = { idea: signatures(plan).idea };
      stage = w.ideas[input.index].assessment?.blocked?'创意已确认，待补同条件实拍或更换方向':'创意已确认，待设计分镜';
      break;
    case 'approve': {
      const key = input.key;
      check(['script', 'frames'].includes(key) && plan.shots.length);
      if ((w.route || config.kind) === 'creative' || w.ideas?.length)
        check(confirmed(plan, 'idea'), '请先选择创意');
      if(selectedScript(w))requirePass(plan,'draft',0);
      requireReviewed(plan,key==='frames'?'frames':'script');
      if (key === 'frames') {
        check(confirmed(plan, 'script'), '请先确认当前分镜');
        check(
          plan.shots.every((s) => s.beat?.source || usable(findAsset(s.asset)) || s.keyframes?.some((f) => findAsset(f.id))),
          '请先补全画面',
        );
      }
      w.approvals ??= {};
      w.approvals[key] = signatures(plan)[key];
      stage = key === 'script' ? '分镜已确认，待准备画面' : '画面已确认，待制作';
      break;
    }
    case 'role': {
      const a = findAsset(input.asset);
      check(a && roles.includes(input.role));
      if(['实拍','产品外观','使用说明'].includes(input.role))
        check(!a.generated&&!a.pendingRun&&!w.runs?.some(r=>r.asset===a.id),'生成结果不可改作产品事实依据');
      if (a.role==='使用说明' || input.role==='使用说明') a.instructionsOnly=true;
      check(!a.instructionsOnly || ['使用说明','待分类'].includes(input.role),'说明图不能改作生成或剪辑素材');
      delete w.audiencePending;delete w.scouting;delete w.discovery;
      a.role = input.role;
      check(
        a.kind === 'audio' || usable(a) || !plan.shots.some((s) => s.asset === a.id),
        '该素材已在分镜中使用，请先换片',
      );
      break;
    }
    case 'draft': {
      if(config.directorVersion&&productTask(plan,config)&&!w.batchChild&&plan.assets.some(a=>['产品外观','使用说明'].includes(a.role)))
        check(w.director&&w.market&&w.selected!=null,'商品任务请先完成本品分析、本土策划和方向确认');
      check(!w.pendingScripts,'请先补全入围脚本');
      check(!w.feasibility||w.selected!=null,'请先完成试验并选择已评审方向');
      check(Array.isArray(input.shots) && input.shots.length && input.shots.length <= 1000);
      if ((w.route || config.kind) === 'creative' || w.ideas?.length)
        check(confirmed(plan, 'idea'), '请先确认创意');
      check(!plan.shots.some((s) => s.locked), '已有锁定镜头，请逐镜修改');
      if (!w.ideas?.length && input.locations) w.locations=locations(input.locations,true,plan.assets);
      if(input.inventory!==undefined){
        const choice=w.ideas?.[w.selected];
        check(choice?.assessment?.real,'仅可补充当前实测方向的原始素材');
        const rows=readInventory(input.inventory,plan.assets);
        check(rows.length&&rows.every(c=>c.real&&c.range&&c.fit&&c.visible&&c.continuous&&
          c.target===choice.script.demo.target&&c.condition===choice.script.scene.condition&&
          choice.locations.some(l=>l.place===c.location)&&!w.runs?.some(r=>r.asset===c.id)),'补件不符合已选方向的实拍条件');
        w.extraProof=rows;
      }
      const scenes=activeLocations(plan);
      check(scenes || !productTask(plan,config),'请先补充产品使用场景');
      const seen = new Set();
      plan.shots = input.shots.map((s) => {
        const old = plan.shots.find((o) => o.uid === s.uid);
        check(!s.uid || old);
        const uid = old?.uid || randomUUID();
        check(!seen.has(uid));
        seen.add(uid);
        check(
          valid(s.text ?? '') &&
            valid(s.cue ?? '', 1000) &&
            Number.isFinite(s.seconds) &&
            s.seconds >= 0.1 &&
            s.seconds <= 600,
        );
        check(!s.asset || usable(findAsset(s.asset)));
        check(Number.isFinite(s.offset ?? 0) && (s.offset ?? 0) >= 0);
        const frameOK=id=>findAsset(id)?.kind==='image' && (!scenes || usable(findAsset(id)));
        check(!s.frame || frameOK(s.frame),'参考资料不能用作关键帧');
        check(
          !s.keyframes ||
            (Array.isArray(s.keyframes) && s.keyframes.every((f) => frameOK(f.id))),
        );
        const shot={ asset: '', offset: 0, locked: false, text: '', cue: '', ...old, ...s, uid };
        // A replacement beat may omit source while the shallow merge keeps reuseUid.
        // Drop derived links before validating order. planBeats rebuilds them from
        // the revised actions. Explicit reuseFrom is applied below, even for the same UID.
        if (!shot.asset && shot.reuseUid &&
            (old?.beat?.source === shot.reuseUid || shot.beat?.source === shot.reuseUid)) {
          delete shot.reuseUid;
        }
        delete shot.trialSource;
        if (adoption?.uid===uid) shot.trialSource=adoption.source;
        else if(old?.trialSource && old.frame===shot.frame) shot.trialSource=old.trialSource;
        if(scenes) shot.blocking=blocking(shot.blocking,scenes,plan.assets);
        return shot;
      });
      for (const [i,s] of plan.shots.entries()) {
        const from=input.shots[i].reuseFrom;
        if (from!==undefined) {
          check(from===null || (Number.isInteger(from) && from>=0 && from<i),'复用只能指向前面的镜头');
          s.reuseUid=from===null?undefined:plan.shots[from].uid;
          delete s.reuseFrom;
        }
        if (s.reuseUid) check(plan.shots.slice(0,i).some(a=>a.uid===s.reuseUid),'复用来源不存在');
        check(s.purpose===undefined || valid(s.purpose,200),'请简述镜头目的');
      }
      if(!w.ideas?.length && productTask(plan,config) && !w.need) w.need=needProfile(input.need);
      if(editorial && !w.ideas?.length && w.need)w.demoRequired=true;
      if(editorial && !w.ideas?.length && w.need && (!w.productScript || input.script))
        w.productScript=productScript(w.need,input.script,plan.assets);
      if(w.ideas?.[w.selected]?.script)requirePass(plan,'ideas',w.selected);
      if(input.voice!==undefined){
        check(!input.voice||plan.assets.some(a=>a.kind==='audio'&&a.role==='配音'&&a.id===input.voice),'请核对配音素材');
        plan.voice=input.voice;
      }
      planBeats(plan,selectedNeed(w));
      const errors=proofShots(w.ideas?.[w.selected]||{script:w.productScript,locations:w.locations},plan.shots,plan.assets,w.runs,draftDirector(w));
      check(!errors.length,errors.join('，'));
      setDirection(plan,selectedScript(w),input);
      requireReviewed(plan,'script');
      if (input.design) {
        check(Array.isArray(input.design.scenes) && Array.isArray(input.design.notes));
        plan.design = input.design;
      }
      const script=selectedScript(w);
      if(script && spoken(script)){
        check(plan.shots.some(s=>s.speaker && s.sound),'请为口播明确说话人、台词和动作节点');
      }
      stage = script?startReview(plan,'draft',previous):'等你确认分镜';
      break;
    }
    case 'sceneFrame': {
      check(activeLocations(plan) && shot && !shot.locked && !shot.asset,'请核对镜头、实拍素材与锁定状态');
      const a=findAsset(input.asset);
      check(a?.kind==='image' && ['实拍','可剪素材'].includes(a.role),'请选择可用的场景图');
      check(confirmed(plan,'script'),'请先确认分镜');
      const progress=sceneView(plan).shots;
      check(progress.slice(0,index).every(s=>s.image?.status==='pass'||s.deferred),'请先通过上一镜或代表画面审核');
      const anchor=plan.shots.find(s=>s.blocking?.location===shot.blocking?.location);
      if(anchor!==shot) {
        const state=sceneView(plan).shots.find(s=>s.uid===anchor.uid);
        check(state.image?.status==='pass','请先通过本场景代表画面审核');
      }
      shot.keyframes??=[];
      if (!shot.keyframes.some(f=>f.id===a.id)) shot.keyframes.push({id:a.id});
      shot.frame=a.id;
      break;
    }
    case 'replace':
    case 'insert': {
      const a = findAsset(input.asset),
        offset = input.offset ?? 0;
      check(usable(a), '先将用途设为实拍或可剪素材');
      check(Number.isFinite(offset) && offset >= 0);
      const insert = action === 'insert';
      check(insert || (shot && !shot.locked), '请先解锁镜头');
      const seconds = insert ? (input.seconds ?? (a.duration ? Math.min(3, a.duration) : 3)) : shot.seconds;
      check(Number.isFinite(seconds) && seconds >= 0.1 && seconds <= 600);
      check(a.kind !== 'video' || seconds + offset <= a.duration + 0.001, '实拍时长不足，请先调整时长或入点');
      const patch = { asset: a.id, offset, originalSound: !!a.hasAudio && input.originalSound !== false };
      if (insert) {
        check(!plan.shots.length || shot);
        plan.shots.splice(index + 1, 0, {
          ...patch,
          uid: randomUUID(),
          seconds,
          cue: a.name,
          text: '',
          locked: false,
          scene: shot?.scene ?? 0,
        });
      } else Object.assign(shot, patch);
      break;
    }
    case 'edit': {
      check(shot);
      if (input.blocking!==undefined) {
        check(!shot.locked && activeLocations(plan),'请核对场景和锁定状态');
        shot.blocking=blocking(input.blocking,activeLocations(plan),plan.assets);
      }
      if (input.text !== undefined) {
        check(valid(input.text));
        shot.text = input.text;
      }
      if (input.cue !== undefined) {
        check(valid(input.cue, 1000));
        shot.cue = input.cue;
      }
      if (input.seconds !== undefined) {
        check(Number.isFinite(input.seconds) && input.seconds >= 0.1 && input.seconds <= 600);
        const a = findAsset(shot.asset);
        check(a?.kind !== 'video' || input.seconds + shot.offset <= a.duration + 0.001, '原片余量不足');
        shot.seconds = input.seconds;
      }
      if (input.frame !== undefined) {
        check(!shot.locked && shot.keyframes?.some((f) => f.id === input.frame));
        shot.frame = input.frame;
      }
      if (input.locked !== undefined) shot.locked = !!input.locked;
      if (input.originalSound !== undefined) shot.originalSound = !!input.originalSound;
      break;
    }
    case 'alignVoice': {
      const script=selectedScript(w);
      check(script?.audio==='voice'&&!w.runs?.some(j=>['running','reserved'].includes(j.state)),'请先完成当前任务并核对配音方案');
      alignVoice(plan,input);
      setDirection(plan,script,{mix:plan.mix});
      w.approvals??={};
      delete w.approvals.script;delete w.approvals.frames;
      stage=startReview(plan,'draft',previous);
      break;
    }
    case 'undo': {
      const last = w.history?.at(-1);
      check(last && digest(before) === last.after, '此后另有编辑，无法直接撤销');
      delete plan.mix;
      Object.assign(plan, last.before);
      w.history.pop();
      break;
    }
    case 'job': {
      check(shot && valid(input.status, 120) && valid(input.taskId, 150) && input.taskId);
      w.jobs ??= [];
      const old = w.jobs.find((j) => j.taskId === input.taskId);
      check(!old || old.uid === shot.uid);
      const entry = old || { taskId: input.taskId, uid: shot.uid, revision: plan.revision };
      if (input.asset) {
        check(findAsset(input.asset));
        entry.asset = input.asset;
      }
      entry.status = input.status;
      if (!old) w.jobs.push(entry);
      break;
    }
    default:
      check(false, '不支持此操作');
  }
  if(previous?.phase==='draft' && ['edit','insert','replace','undo'].includes(action) &&
     previous.key!==reviewKey(plan,'draft')){
    stage=startReview(plan,'draft',previous);
    if(w.approvals){delete w.approvals.script;delete w.approvals.frames}
  }
  const after = digest(snapshot(plan));
  if (after !== digest(before) && action !== 'undo') {
    w.history = [...(w.history || []).slice(-9), { before, after }];
    delete plan.agent;
  }
  if (action === 'undo') delete plan.agent;
  if (!stage && after !== digest(before))
    stage = confirmed(plan, 'script') ? '画面已更新，待确认' : '分镜已更新，待确认';
  w.log = [
    ...(w.log || []).slice(-79),
    {
      action,
      stage,
      revision: plan.revision + 1,
      at: Date.now(),
      uid: shot?.uid,
      choice: w.selected,
      key: input.key,
      signature: w.approvals?.[input.key || 'idea'],
    },
  ];
  return stage;
}
