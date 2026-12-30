import {briefForScout} from './creative-scout.mjs';
import {audienceBrief,contextId} from './audience-review.mjs';
import {motionHistory} from './generation-experience.mjs';
import {taskVideoPreference} from './project-status.mjs';
import {defaultVideoModel} from './video-model.mjs';
import {intake,evidenceBrief} from './director.mjs';
import {needsDiscovery,conceptBrief,discoveryInstructions} from './creative-plan.mjs';
import {productionJob,nextJob,stageOf,needsAlignment} from './production-flow.mjs';
import {assist,planning,productNotes,rememberProduct} from './product-continuity.mjs';
import {store} from './agent-queue.mjs';
import {trialBrief} from './demo-feasibility.mjs';
import { replaceDuplicates, recordReview, reviewBrief } from './product-script.mjs';
import { comparisonView, recordComparison } from './film-comparison.mjs';
import { generate } from './story-build.mjs';
import { productionView, productionChange } from './shot-production.mjs';
import { sceneView, reviewScenes } from './scene-review.mjs';
import { creativeBrief, craftView, recordCraft } from './creative-review.mjs';
import { finalVerdict,feedbackFor,batchSource, batchTicket, batchResult } from './batches.mjs';
import { chooseSkill, skillHistory } from './agent-queue.mjs';
import { snapshotSkill } from './creative-skills.mjs';
import { setTimeout as wait } from 'node:timers/promises';
import {
  pendingComparison, enqueue,
  cancelTask,
  observe,
  taskFor,
  taskView,
  claim,
  owned,
  renew,
  finish,
} from './agent-queue.mjs';
import { remember, resume, lastProject } from './workspace-resume.mjs';
import { join } from 'node:path';
import { lstatSync } from 'node:fs';
import {
  archivedProject,
  markProject,
  projectIsBusy,
  invalidateProject,
  listProjects,
} from './project-status.mjs';
import { importAsset, savePlan } from './story-media.mjs';
import { streamVideoFile } from './delivery-preview.mjs';
import { filmInfo } from './workspace-film.mjs';
import { change, check, readWorkspace, signatures, confirmed, roles, digest } from './workspace-model.mjs';

const tabs = new Map(),
  events = new Map();
export function snapshot(id, version) {
  const dir = archivedProject(id);
  check(dir, '项目已移走');
  const { plan, config } = readWorkspace(dir),
    film = filmInfo(id, version);
  const token = digest([
    id,
    version,
    plan.revision,
    film?.view.revision,
    config,
    lstatSync(join(dir, 'edit-plan.json'), { throwIfNoEntry: false })?.mtimeMs,
  ]);
  return { dir, plan, config, film, token };
}
export function queueComparison(id) {
  if(!archivedProject(id))return;
  const version='latest';
  const {plan,film,token}=snapshot(id,version);
  const view=comparisonView(plan,film?.view);
  if(view?.key && view.state!=='pass' && taskFor(id)?.state!=='running')
    enqueue(id,version,token,'comparison',500);
}

function compare(state,version,input){
  const {dir,plan,film}=state;
  check(!productionView(plan)?.live && plan.agent?.state!=='pending','请先完成素材制作和匹配');
  const report=recordComparison(plan,film?.view,input);
  const repair=report.repair;
  if(repair){
    if(plan.workspace.productionPaused || !['latest',''].includes(version)){
      report.stop='制作已暂停或不是当前工程，保留修正方案';
    }else{
      const edits=new Map();
      for(const h of plan.workspace.comparisons){
        if(h.source===report.source && (h.repair?.applied || h===report))
          for(const e of h.repair.edits)edits.set(e.uid+':'+e.kind,e);
      }
      try{
        generate(dir,[...edits.values()]);
        repair.applied=true;
      }catch(error){
        report.stop='已停止自动重剪，需核对工程。'+error.message.slice(0,150);
      }
    }
  }
  return report;
}
function context(input, state) {
  const {
    tab,
    seq,
    page,
    t,
    indices = [],
    kind,
    asset,
    sourceTime,
    caption,
    range,
    area,
    idea,
    pinned,
  } = input;
  check(typeof tab === 'string' && /^[\w-]{10,64}$/.test(tab) && Number.isSafeInteger(seq));
  const prev = tabs.get(tab);
  check(!prev || prev.seq < seq, '已忽略过期选择');
  check(['assets', 'ideas', 'shots', 'preview'].includes(page));
  check(['project', 'shot', 'clip', 'caption', 'range', 'asset', 'idea', 'area', 'none'].includes(kind));
  const preview = page === 'preview',
    film = state.film?.view;
  const list = preview
    ? film?.clips.filter((c) => c.kind !== 'sound').sort((a, b) => a.start - b.start)
    : state.plan.shots;
  check(
    Array.isArray(indices) && indices.length <= 100 && indices.every((i) => Number.isInteger(i) && list?.[i]),
  );
  if (t != null) check(preview && Number.isFinite(t) && t >= 0 && t <= film?.duration);
  if (asset) check(state.plan.assets.some((a) => a.id === asset));
  if (sourceTime != null)
    check(
      asset &&
        Number.isFinite(sourceTime) &&
        sourceTime >= 0 &&
        sourceTime <= state.plan.assets.find((a) => a.id === asset).duration + 0.1,
    );
  if (idea != null) check(Number.isInteger(idea) && state.plan.workspace.ideas?.[idea]);
  if (caption != null) check(Number.isInteger(caption) && film?.cues[caption]);
  if (range)
    check(
      Array.isArray(range) &&
        range.length === 2 &&
        range.every(Number.isFinite) &&
        range[0] >= 0 &&
        range[0] < range[1] &&
        range[1] <= film?.duration,
    );
  if (area)
    check(
      Array.isArray(area) && area.length === 4 && area.every((n) => Number.isFinite(n) && n >= 0 && n <= 1),
    );
  return {
    tab,
    seq,
    page,
    kind,
    asset,
    sourceTime,
    caption,
    range,
    area,
    idea,
    t,
    pinned: !!pinned,
    indices,
    at: Date.now(),
  };
}
function activeProject(id) {
  const now = Date.now();
  const live = [...tabs.values()].filter(
    (c) => c.kind !== 'none' && now - c.at < (c.pinned ? 3600000 : 600000) && (!id || c.id === id),
  );
  const pins = live.filter((c) => c.pinned);
  const choices = pins.length
    ? pins
    : new Set(live.map((c) => c.id)).size > 1
      ? live
      : live.filter((c) => c.kind !== 'project');
  const targets = choices.length ? choices : live;
  if (targets.length !== 1)
    return {
      ambiguous: targets.length > 1,
      projects: targets.map((c) => c.id),
      error: targets.length ? '有多个引用，请固定一个目标或指定项目' : '请在快剪画布重新选中目标',
    };
  return { target: targets[0] };
}
function active(id) {
  const result = activeProject(id);
  if (!result.target) return result;
  const c = result.target,
    state = snapshot(c.id, c.version);
  check(state.token === c.token, '引用已失效，请在当前版本重新选择');
  const film = state.film?.view,
    pictures = film?.clips.filter((f) => f.kind !== 'sound').sort((a, b) => a.start - b.start);
  const shots = c.indices.map((i) => {
    if (c.page !== 'preview') return { number: i + 1, ...state.plan.shots[i] };
    const clip = pictures[i];
    return {
      ...clip,
      number: i + 1,
      file: state.film.files[clip.key].path,
      sourceTime:
        c.t >= clip.start && c.t <= clip.end ? clip.offset + (c.t - clip.start) * clip.speed : undefined,
    };
  });
  return {
    ...c,
    project: state.dir,
    shots,
    cue: film?.cues[c.caption],
    material: state.plan.assets.find((a) => a.id === c.asset),
    proposal: state.plan.workspace.ideas?.[c.idea],
  };
}

export function projectCreated(id) {
  const { token } = snapshot(id, '');
  remember(id, '', token, { page: 'assets' });
  enqueue(id, '', token, 'created', 3000);
}

function agentStatus(id, token) {
  const view = taskView(id, token);
  if (view?.automatic && view.kind!=='comparison') {
    const active = activeProject();
    const target = active.target || lastProject();
    if (active.ambiguous || target?.id !== id) view.automatic = false;
  }
  return view;
}

export function storyUploaded(id, version) {
  const { token } = snapshot(id, version);
  remember(id, version, token, { page: 'assets' });
  if (batchSource(id)) cancelTask(id);
  else enqueue(id, version, token, 'materials', 3000);
}

function busy(id, services) {
  return (
    services.opening.has(id) || services.trashing.has(id) || services.exporting.has(id) || projectIsBusy(id)
  );
}

async function takeTask(input, services, res) {
  const automatic = input.action === 'wait';
  const deadline = Date.now() + (automatic ? 20000 : 0);
  const unwatch = automatic ? observe(input.id) : null;
  try {
    do {
      if (res.destroyed) return { available: false };
      const active = activeProject();
      let due=automatic && !input.id && pendingComparison();
      if(due && (!archivedProject(due.id)||busy(due.id,services))){
        if(!archivedProject(due.id))cancelTask(due.id);
        due=null;
      }
      if (!due && !input.id && active.ambiguous) {
        if (!automatic) return { available: false, ambiguous: true, projects: active.projects };
      } else {
        const target = input.id ? { id: input.id, version: input.version } : due || active.target || lastProject();
        const row = target?.id && taskFor(target.id);
        if (row && (target.version == null || target.version === row.version) && archivedProject(row.id)) {
          const ready = row.state === 'pending' || (!automatic && row.state === 'manual');
          if (ready && (!automatic || Date.now() >= row.due) && !busy(row.id, services)) {
            const { token, plan, config, film, dir } = snapshot(row.id, row.version);
            if (token !== row.token || plan.agent?.state === 'pending') {
              if(row.kind==='comparison' && row.state==='pending'){
                cancelTask(row.id);
                if(plan.agent?.state!=='pending' && !plan.workspace.productionPaused)queueComparison(row.id);
              }
              if (!automatic) return { available: false, changed: true, id: row.id };
            } else {
              const ticket = claim(row, automatic);
              if(ticket&&row.kind==='audience')return {...ticket,creativeSkill:undefined,available:true,audienceBrief:audienceBrief(plan.workspace.audiencePending,plan.workspace.director,plan.workspace.market)};
              if(ticket&&row.kind==='editorial')return {...ticket,creativeSkill:undefined,available:true,editorialBrief:reviewBrief(plan,true)};
              const batch=row.kind==='batch'&&ticket?batchTicket(row.id):undefined;
              if(['audience','pending'].includes(batch?.batch.screening?.state))return {...ticket,creativeSkill:undefined,available:true,...batch};
              if (ticket)
                return {
                  available: true,
                  ...ticket,
                  rewriteBrief:row.kind==='rewrite'?plan.workspace.editorial?.repairs:undefined,
                  scoutBrief:row.kind==='replenish'?briefForScout(plan.workspace):undefined,
                  directorBrief:row.kind==='concepts'?conceptBrief(plan.workspace):
                    needsDiscovery(plan,config)?{...evidenceBrief(plan.assets,plan.workspace.brief||config.brief,plan.workspace.market),
                      phase:'discover',instructions:discoveryInstructions}:
                    plan.workspace.director||intake(plan.assets,plan.workspace.brief||config.brief,plan.workspace.market),
                  flow:stageOf(plan,{production:productionView(plan),film:film?.view,comparison:comparisonView(plan,film?.view),
                    approved:{idea:confirmed(plan,'idea'),script:confirmed(plan,'script')},task:row}),
                  finalReview:row.kind==='editorial'?undefined:finalVerdict(row.id),
                  feedback:row.kind==="editorial"?undefined:feedbackFor(dir,plan),
                  planning:row.kind==='editorial'?undefined:planning(plan,productNotes(store(),dir,row.id,plan)),
                  feasibilityBrief:row.kind==='editorial'?undefined:trialBrief(plan),
                  editorialBrief: reviewBrief(plan,row.kind==='editorial'),
                  comparisonBrief: comparisonView(plan,film?.view),
                  creativeBrief: creativeBrief(plan, config),
                  scene: sceneView(plan,film?.view),
                  production: productionView(plan),
                  craftChecks: craftView(plan, config, film?.view, row.version),
                  ...batch,
                  title: config.title,
                  route: plan.workspace.route || config.kind,
                };
            }
          }
          if (!automatic) return { available: false, id: row.id, state: row.state, message: row.message };
        } else if (!automatic) return { available: false, id: target?.id };
      }
      await wait(400);
    } while (Date.now() < deadline);
    return { available: false };
  } finally {
    unwatch?.();
  }
}

// Dispatch just one follow-up. Never requeue a running cloud request or an unchanged failure.
function followShot(id,version,token,plan,operation,reviews) {
  const kind=productionJob(productionView(plan),{op:operation,reviews});
  if(kind)enqueue(id,version,token,kind,500);
}

async function agentApi(req, res, services) {
  const { send, readJson, origin } = services;
  if (req.method !== 'POST' || req.headers.origin !== origin)
    return send(res, 403, { error: '仅允许本机 Agent 操作' });
  const input = await readJson(req, 4 * 1024 * 1024);
  check(input && typeof input === 'object' && (!input.id || typeof input.id === 'string'));
  if (input.action === 'continue' || input.action === 'wait')
    return send(res, 200, await takeTask(input, services, res));
  check(
    typeof input.id === 'string' &&
      input.id &&
      typeof input.task === 'string' &&
      typeof input.lease === 'string',
  );
  const row = owned(input);
  const { id, version } = row;
  const { plan, config, token, dir, film } = snapshot(id, version);
  if (row.token !== token) return send(res, 409, { error: '工程已更新，旧待办失效' });
  if (input.action === 'renew') return send(res, 200, { expires: renew(row) });
  check(['result', 'release'].includes(input.action));
  const message = typeof input.message === 'string' && input.message.trim();
  check(message && message.length <= 500, '请简要说明处理结果或缺口');
  if (input.action === 'release') {
    finish(row, token, message, true);
    return send(res, 200, { ok: true });
  }
  if (busy(id, services)) return send(res, 409, { error: '项目正在处理中' });
  if (row.kind === 'batch') {
    batchResult(row, input, message, snapshot);
    return send(res, 200, { ok: true });
  }
  check(!(input.craft || input.sceneReviews) || row.kind !== 'consult', '试评不能修改项目');
  let updated = token;
  let stage;
  const audience=row.kind==='audience';
  const action = audience?'audience':input.change?.action;
  check(audience===!!input.audienceReview,'消费者评估必须单独回传');
  if(audience){
    check(!input.change&&!input.craft&&!input.sceneReviews&&!input.assistance,'消费者评估不得修改脚本');
    stage=change(plan,{action,review:input.audienceReview},config);
  }
  if(input.assistance){
    check(!['consult','editorial','comparison'].includes(row.kind),'审核与咨询不能修改协助记录');
    check(!input.change||input.change.action!=='production','协助记录不能同时启动生成');
  }
  if(row.kind==='concepts')check(action==='ideas'&&plan.workspace.discovery,'请按本轮产品理解提交首轮创意');
  if(row.kind==='replenish')check(action==='replenish'&&!input.craft&&!input.assistance&&!input.sceneReviews,'请仅提交新机会');
  if(row.kind==='completeIdeas')check(action==='completeIdeas','请补全入围脚本');
  const trial=row.kind==='feasibility';
  check(trial===!!input.feasibilityReview,'试验核查需单独回传');
  if(trial){
    check(!input.change&&!input.craft&&!input.sceneReviews,'试验核查不能同时创作或生成素材');
    stage=change(plan,{action:'feasibility',review:input.feasibilityReview},config);
  }
  const review=row.kind==='editorial';
  check(review===!!input.editorialReview,'评审必须单独提交');
  if(review){
    check(!input.change && !input.craft && !input.sceneReviews,'独立评审不可同时创作或修改脚本');
    stage=recordReview(plan,input.editorialReview);
    const replacement=replaceDuplicates(plan.workspace);
    if(replacement)stage=change(plan,replacement,config);
  }
  if(row.kind==='rewrite')check(plan.workspace.editorial?.state==='revise' &&
    action===plan.workspace.editorial.phase,'只修订退回的阶段');
  if (input.change) {

    const allowed =
      row.kind==='concepts'?['ideas']:row.kind==='replenish'?['replenish']:row.kind==='completeIdeas'?['completeIdeas']:row.kind==='rewrite' ? [plan.workspace.editorial.phase] : row.kind === 'storyboard'
        ? ['draft']
        : ['created', 'materials', 'brief'].includes(row.kind)
          ? ['discover', 'ideas', 'draft']
          : [];
    if (action==='sceneFrame') check(false,'生成画面请先通过 production.reserve 预检，再按回执绑定。已有图片用 production.use');
    if (['pictures','materials','production'].includes(row.kind)) allowed.push('production');
    if(row.kind==='alignment')allowed.push('alignVoice');
    if(row.kind==='materials')allowed.push('retest','alignVoice');
    check(allowed.includes(action), '该任务仅允许回写提案、分镜草稿或处理说明');
    if(action==='ideas'&&config.directorVersion>=2&&plan.assets.some(a=>['产品外观','使用说明'].includes(a.role)))
      contextId(input.contextId,[plan.workspace.consumerReview?.context,...(plan.workspace.consumerReview?.critics||[])]);
    if (action === 'ideas'||action==='discover')
      check(!confirmed(plan, 'idea') && !confirmed(plan, 'script'), '已确认内容，请勿覆盖');
    if (action === 'draft') check(!confirmed(plan, 'script'), '已确认分镜，请勿覆盖');
    if (action==='production') stage=await productionChange(dir,plan,input.change);
    else stage = change(plan, input.change, {...config,semanticReview:true,authorContext:input.contextId,readMotion:()=>motionHistory(store(),taskVideoPreference(dir)?.model||defaultVideoModel)});
  }
  if(input.assistance)assist(plan,input.assistance);
  const chosen=taskView(id,token)?.creativeSkill;
  if(chosen?.rules?.length && row.kind!=='consult' && input.change && !['production','retest','discover'].includes(input.change.action)){
    const active=craftView(plan,config,film?.view,version);
    const rules=chosen.rules.filter(rule=>!active.some(c=>c.rule===rule.id && c.skill===chosen.name && c.version===chosen.version));
    check(rules.every(rule=>input.craft?.some(c=>c.rule===rule.id)||input.skippedRules?.some(c=>
      c.id===rule.id && typeof c.reason==='string' && c.reason.trim().length>=3)),
      '请逐条绑定已选创作技能，或记录不适用的原因');
    plan.workspace.skillDecisions??=[];
    plan.workspace.skillDecisions.push({name:chosen.name,version:chosen.version,stage:row.kind,
      skipped:rules.filter(r=>!input.craft?.some(c=>c.rule===r.id)).map(r=>({id:r.id,reason:input.skippedRules.find(c=>c.id===r.id).reason.slice(0,240)}))});
  }
  if (input.craft)
    recordCraft(plan, config, film?.view, version, input.craft, taskView(id, token)?.creativeSkill);
  if (input.sceneReviews) {
    check(!productionView(plan)?.live,'先登记当前任务结果，再审核');
    reviewScenes(plan,film?.view,input.sceneReviews);
  }
  check((row.kind==='comparison')===!!input.comparison,'成片对比待办需提交完整对比记录');
  const report=input.comparison && compare({dir,plan,film},version,input.comparison);
  if (audience || trial || review || input.assistance || input.change || input.craft || input.sceneReviews || report) {
    if(!report?.repair?.applied)check(snapshot(id, version).token === token, '项目已更新');
    const revision = plan.revision++;
    savePlan(dir, plan, revision);
    rememberProduct(store(),dir,id,plan);
    if (stage) markProject(dir, 'paused', stage);
    if(report)markProject(dir,'ready',report.repair?.applied?'已重剪，等待复审':report.state==='pass'?'成片对比通过，待你确认':'成片对比有待处理项');
    invalidateProject(dir);
    updated = snapshot(id, version).token;
    const page = audience || trial || ['discover','ideas','replenish','retest','completeIdeas'].includes(action) || (review && plan.workspace.editorial?.phase!=='draft') ? 'ideas' : !action && film ? 'preview' : 'shots';
    events.set(id, { at: Date.now(), token: updated, page });
    remember(id, version, updated, { page });
  }
  finish(row, updated, message);
  const job=nextJob(plan.workspace,action,{trial,review});
  if(job)enqueue(id,version,updated,job,0);
  else if(review&&plan.workspace.editorial?.state==='pass'&&plan.workspace.editorial.phase==='draft'&&needsAlignment(plan)&&plan.voice&&!plan.workspace.productionPaused)
    enqueue(id,version,updated,'alignment',500);
  else if(report?.repair?.applied)queueComparison(id);
  else followShot(id,version,updated,plan,input.change?.op,input.sceneReviews);
  services.syncProjects(true);
  return send(res, 200, { ok: true, token: updated, production: productionView(plan) });
}

export async function workspaceApi(req, res, url, services) {
  const { send, readJson, origin, opening, exporting, trashing, syncProjects } = services;
  const q = url.searchParams,
    id = q.get('id'),
    version = q.get('version') || '',
    action = q.get('action') || 'read';
  res.setHeader('Cache-Control', 'no-store');
  if ((req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site')
    return send(res, 403, { error: '仅允许本机工作台访问' });
  const get = req.method === 'GET' || req.method === 'HEAD';
  if (!get && (req.method !== 'POST' || req.headers.origin !== origin))
    return send(res, 403, { error: '操作来源无效' });
  try {
    if (action === 'agent') return await agentApi(req, res, services);
    if (get && action === 'resume') {
      const current = activeProject();
      if (!id && current.ambiguous) return send(res, 200, { available: false, ...current });
      const selected = id ? null : current.target;
      return send(res, 200, resume(id || selected?.id, q.get('version') ?? selected?.version, snapshot));
    }
    if (get && action === 'context') return send(res, 200, active(id));
    // Read the complete body before taking the revision snapshot. A second
    // request may have committed while this client was still sending JSON.
    const input = get || action === 'upload' ? {} : await readJson(req, 4 * 1024 * 1024);
    const state = snapshot(id, version);
    const { dir, plan, film, config, token } = state;
    if (get) {
      if (action === 'skill-history') return send(res, 200, skillHistory(id));
      if(action==='poll' && q.get('since')!==token && (!version||version==='latest') &&
          plan.workspace.comparisons?.length && !plan.workspace.productionPaused && !busy(id,services)){
        const previous=plan.workspace.comparisons.at(-1);
        const current=comparisonView(plan,film?.view);
        const task=taskFor(id);
        if(current?.state==='stale' && current.source===previous.source && (!task||task.state==='done'))
          queueComparison(id);
      }
      if (action === 'poll')
        return send(res, 200, {
          token,
          revision: plan.revision,
          production: q.get('watch')==='shots' && q.get('since')!==token ? productionView(plan) : undefined,
          event: events.get(id),
          agent: agentStatus(id, token),
          planning:q.get('since')!==token?planning(plan,productNotes(store(),dir,id,plan)):undefined,
        });
      if (action === 'media') {
        const file = film?.files[Number(q.get('key'))];
        if (file && film.view.revision === q.get('rev') && (await streamVideoFile(req, res, file))) return;
        return send(res, 404, { error: '媒体已变更' });
      }
      const { history = [], craft, sceneReviews, comparisons, ...workspace } = plan.workspace;
      if(workspace.audiencePending)workspace.audiencePending={count:workspace.audiencePending.items.length};
      if(workspace.feasibility){
        const {pool,...summary}=workspace.feasibility;
        workspace.feasibility=summary;
      }
      const task = listProjects().find((p) => p.id === id);
      const response={
        config,
        agent: agentStatus(id, token),
        reviewAvailable:(!version||version==='latest')&&!!task?.delivery?.files?.some(file=>/^latest\/[^/]+\.(mp4|mov|webm)$/i.test(file)),
        finalReview:finalVerdict(id),
        feedback:feedbackFor(dir,plan),
        planning:planning(plan,productNotes(store(),dir,id,plan)),
        resume: q.get('restore') === '1' ? resume(id, version, () => state) : undefined,
        token,
        film: film?.view,
        creativeBrief: creativeBrief(plan, config),
        scene: sceneView(plan,film?.view),
        production: productionView(plan),
        comparison: comparisonView(plan,film?.view),
        craft: craftView(plan, config, film?.view, version),
        stage: task?.stage,
        state: task?.state,
        roles,
        plan: { ...plan, workspace },
        canUndo: history.length > 0,
        approved: Object.fromEntries(Object.keys(signatures(plan)).map((k) => [k, confirmed(plan, k)])),
      };
      response.flow=stageOf(plan,response);
      return send(res,200,response);
    }

    if (action === 'context' && input.close) {
      if (tabs.get(input.tab)?.id === id) tabs.delete(input.tab);
      return send(res, 200, {});
    }
    if (q.get('token') !== token) return send(res, 409, { error: '项目已更新，请刷新后重新选择' });
    if (action === 'context') {
      const c = context(input, state);
      if (!input.passive) remember(id, version, token, c);
      tabs.set(c.tab, { ...c, id, version, token });
      if (tabs.size > 200) tabs.delete(tabs.keys().next().value);
      return send(res, 200, { at: c.at });
    }
    if (action === 'locate') {
      check(['shots', 'preview', 'ideas', 'assets'].includes(input.page));
      if (input.index != null) check(Number.isInteger(input.index) && plan.shots[input.index]);
      if (input.t != null) check(Number.isFinite(input.t) && input.t >= 0 && input.t <= film?.view.duration);
      events.set(id, { at: Date.now(), token, page: input.page, index: input.index, t: input.t });
      return send(res, 200, { ok: true });
    }
    if (opening.has(id) || trashing.has(id) || exporting.has(id) || projectIsBusy(id))
      return send(res, 409, { error: '项目正在处理，请稍后重试' });
    opening.add(id);
    try {
      let stage,comparisonReport;
      if (action === 'skill') {
        check(plan.agent?.state !== 'pending', '请先完成匹配');
        check(['assets', 'ideas', 'shots', 'preview'].includes(input.page));
        const chosen = input.skill ? snapshotSkill(input.skill, input.revision) : null;
        chooseSkill(id, version, token, input.task, chosen, input.note, input.quick === true);
        remember(id, version, token, { page: input.page });
        return send(res, 200, agentStatus(id, token));
      }
      if (action === 'upload') {
        check(plan.agent?.state !== 'pending', '请先完成匹配');
        const a = await importAsset(dir, q.get('name') || '', req);
        a.role = roles.includes(q.get('role')) ? q.get('role') : '待分类';
        const running=plan.workspace.runs?.find(j=>j.state==='running');
        if (running && a.kind===running.phase) a.pendingRun=running.run;
        delete plan.workspace.audiencePending;delete plan.workspace.scouting;delete plan.workspace.discovery;
        plan.assets.push(a);
      } else {
        check(action === 'change');
        check(input.action!=='sceneFrame','请按逐镜制作协议预检和登记生成结果，现有素材用 production.use');
        if (
          input.action === 'approve' &&
          ['script', 'frames'].includes(input.key) &&
          confirmed(plan, input.key)
        )
          return send(res, 200, { token, revision: plan.revision });
        if(input.action==='comparison'){
          const task=taskFor(id);
          check(!task || task.state==='done'||(task.kind==='comparison' && task.state==='pending'),'请先在当前待办中提交结果');
          comparisonReport=compare(state,version,input.comparison);
        } else if(input.action==='assistance'){
          check(!taskFor(id)||taskFor(id).state==='done','请在当前待办中补充协助记录');
          assist(plan,input.rows);
          stage='已更新协助项，未改变审核结论';
        } else if (['discover','replenish','audience','feasibility','completeIdeas'].includes(input.action)||plan.workspace.discovery&&input.action==='ideas'){
          check(false,'请在当前助手待办中回传产品分析、创作或评审结果');
        } else if (['craft','sceneReview'].includes(input.action)) {
          const task = taskView(id, token);
          check(!task || task.state === 'done', '请在当前待办结果中一起记录检查');
          check(plan.agent?.state !== 'pending', '请先完成匹配');
          if (input.action==='sceneReview') {
            check(!productionView(plan)?.live,'先登记当前任务结果，再审核');
            reviewScenes(plan,film?.view,input.sceneReviews);
          }
          else recordCraft(plan, config, film?.view, version, input.craft);
        } else if (input.action==='production') {
          check(plan.agent?.state!=='pending','请先完成匹配');
          stage=await productionChange(dir,plan,input);
        } else stage = change(plan, input, {...config,semanticReview:true,authorContext:input.contextId,readMotion:()=>motionHistory(store(),taskVideoPreference(dir)?.model||defaultVideoModel)});
      }
      if (!comparisonReport?.repair?.applied && snapshot(id, version).token !== token)
        return send(res, 409, { error: '操作期间项目已更新，请重新检查素材' });
      if (input?.action === 'choose' && !stage) return send(res, 200, { token, revision: plan.revision });
      const revision = plan.revision++;
      savePlan(dir, plan, revision);
      rememberProduct(store(),dir,id,plan);
      if (stage) markProject(dir, 'paused', stage);
      invalidateProject(dir);
      syncProjects(true);
      const updated = snapshot(id, version).token;
      const job=nextJob(plan.workspace,input?.action);
      if(job)enqueue(id,version,updated,job,0);
      else if(comparisonReport){
        cancelTask(id);
        if(comparisonReport.repair?.applied)queueComparison(id);
      } else if (batchSource(id)) cancelTask(id);
      else if (action === 'upload' && plan.workspace.runs?.some(j=>j.state==='running')) cancelTask(id);
      else if (action === 'upload' || input?.action === 'role')
        enqueue(id, version, updated, 'materials', q.get('more') === '1' ? 60000 : 1800);
      else if (input.action === 'brief') enqueue(id, version, updated, 'brief');
      else if (input.action === 'choose' && stage && !plan.workspace.ideas?.[input.index]?.assessment?.blocked) enqueue(id, version, updated, 'storyboard');
      else if (input.action === 'approve' && plan.workspace.productionPaused)
        cancelTask(id);
      else if (input.action === 'approve'){
        const kind=productionJob(productionView(plan),{approval:input.key});
        if(kind)enqueue(id,version,updated,kind);
      }
      else {
        cancelTask(id);
        followShot(id,version,updated,plan,input.action==='production'?input.op:null,
          input.action==='sceneReview'?input.sceneReviews:null);
      }
      const page =
          action === 'upload' || input.action === 'role'
            ? 'assets'
            : ['brief', 'ideas', 'choose','retest','feasibility'].includes(input.action)
              ? 'ideas'
              : 'shots';
      remember(id, version, updated, { page });
      if (action==='change' && ['ideas','retest','draft','sceneFrame','production','sceneReview'].includes(input.action))
        events.set(id,{at:Date.now(),token:updated,page});
      return send(res, 200, {
        revision: plan.revision,
        production: productionView(plan),
        asset: action === 'upload' ? plan.assets.at(-1).id : undefined,
        token: updated,
      });
    } finally {
      opening.delete(id);
    }
  } catch (e) {
    if (res.headersSent) return;
    send(res, e.status || 400, { error: e.status ? e.message : '无法处理当前版本，请刷新并检查素材' });
  }
}
