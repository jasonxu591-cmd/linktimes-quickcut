import {proofGuide} from './creative-path.mjs';
import {audienceBrief,criticInstructions,contextId} from './audience-review.mjs';
import {motionHistory} from './generation-experience.mjs';
import {taskVideoPreference} from './project-status.mjs';
import {defaultVideoModel} from './video-model.mjs';
import {blindItems,discovery} from './director-checks.mjs';
import {direct,intake,readInventory} from './director.mjs';
import {deliveryState,recovery,needsAlignment} from './production-flow.mjs';
import {reviewStamp,initReview,latestVerdict,resolveVisual,approved,reviewState,reviewAction,visualReport,learning,heartbeat} from './final-review.mjs';
import {inspectSlots,expandRecipe,recipe,content,variation,inLibrary,checkSlots,profile,audit,comparePair} from './production-recipe.mjs';
import {identity,productNotes} from './product-continuity.mjs';
import {comparisonView} from './film-comparison.mjs';
import {selectedScript} from './product-script.mjs';
import {marketPlan} from './market-plan.mjs';
import {inheritEvidence} from './demo-feasibility.mjs';
import {screenBatch,recordReview,variants} from './product-script.mjs';
import { requireComparison } from './film-comparison.mjs';
import { needProfile } from './product-story.mjs';
import { locations, productTask, requireReviewed, sceneView } from './scene-review.mjs';
import { filmInfo } from './workspace-film.mjs';
import { recordCraft, craftView } from './creative-review.mjs';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, copyFileSync, constants } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  deliveryVideo,
  sectionDirectory,
  archive,
  archivedProject,
  webRoot,
  markProject,
  listProjects,
  projectIsBusy,
  invalidateProject,
} from './project-status.mjs';
import { createProject } from './project-create.mjs';
import { createReadStream } from 'node:fs';
import { skillDir, skill, updateSkill, listSkills, snapshotSkill } from './creative-skills.mjs';
import { change, check, digest, readWorkspace, usable } from './workspace-model.mjs';
import { importAsset, mediaFile, savePlan } from './story-media.mjs';
import { store as agentStore,enqueue, cancelTask, taskFor, finish } from './agent-queue.mjs';
import { remember } from './workspace-resume.mjs';
let db;
function store() {
  if (!db) {
    const dir = join(webRoot, '..', '.workflow', 'batches', digest(archive));
    mkdirSync(dir, { recursive: true, mode: 448 });
    db = new DatabaseSync(join(dir, 'data.sqlite'));
    initReview(db);
    db.exec(
      'PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS recipes(key TEXT PRIMARY KEY, source TEXT, body TEXT); CREATE TABLE IF NOT EXISTS batch_members(child TEXT PRIMARY KEY,parent TEXT); CREATE TABLE IF NOT EXISTS batches(id TEXT PRIMARY KEY,rev INTEGER,body TEXT)',
    );
  }
  return db;
}
export function finalVerdict(id){return latestVerdict(store(),id)}
export function feedbackFor(dir,plan){return learning(store(),identity(dir,plan))}
export function batchSource(id) {
  return !!store().prepare('SELECT 1 FROM batches WHERE id=?').get(id);
}
function read(id) {
  const r = store().prepare('SELECT body FROM batches WHERE id=?').get(id);
  check(r && archivedProject(id), '找不到批次');
  return JSON.parse(r.body);
}
function save(b) {
  const prev = b.rev++;
  check(
    store()
      .prepare('UPDATE batches SET rev=?,body=? WHERE id=? AND rev=?')
      .run(b.rev, JSON.stringify(b), b.id, prev).changes,
    '批次已更新，请刷新',
  );
}
const active = new Set();
const valid = (x, m = 500) => typeof x === 'string' && x.trim() && x.length <= m;
function master(id){
  const row=store().prepare('SELECT body FROM recipes WHERE key=?').get(id);
  check(row,'找不到指定模板版本');
  return JSON.parse(row.body);
}
function freeze(input,snapshot){
  const {plan,film,config,token,dir}=snapshot(input.id,'latest');
  check((!input.version||input.version==='latest')&&input.token===(input.version?token:snapshot(input.id,'').token)&&film?.view?.revision,'工程已变更，请刷新当前预览');
  requireReviewed(plan,'film',film.view);
  requireComparison(plan,film.view,config);
  check(comparisonView(plan,film.view)?.state==='pass','仅能沉淀已通过对照审核的商品成片');
  const p=listProjects().find(p=>p.id===input.id);
  const rev=p?.versions.find(v=>v.id==='latest')?.updatedAt;
  check(rev&&p.delivery?.files.some(f=>dirname(f)==='latest'&&p.delivery.fileTimes[f]>=rev),'请先确认并交付当前版本');
  approved(store(),input.id);
  const used=new Set(plan.shots.map(x=>x.asset));
  const keys=Object.fromEntries(plan.assets.filter(a=>used.has(a.id)||['使用说明','产品外观'].includes(a.role))
    .map(a=>[a.id,content(dir,a)]));
  if(plan.voice)keys[plan.voice]=content(dir,{id:plan.voice});
  const t=recipe(plan,film.view,input.id,identity(dir,plan),keys);
  if(plan.voice&&!used.has(plan.voice))delete keys[plan.voice];
  const prior=store().prepare('SELECT body FROM recipes WHERE key=?').get(t.key);
  if(prior)return JSON.parse(prior.body);
  t.version=store().prepare('SELECT count(*) AS n FROM recipes WHERE source=?').get(input.id).n+1;
  t.name=config.title||input.id;
  store().prepare('INSERT INTO recipes VALUES(?,?,?)').run(t.key,input.id,JSON.stringify(t));
  return t;
}
function importLibrary(t,dir){
  const src=archivedProject(t.source);
  check(src,'模板来源工程已移走，请仅沿用结构');
  const old=readWorkspace(src).plan;
  const plan=dir?readWorkspace(dir).plan:{assets:[]};
  check(!plan.assets.length,'只能向全新批次导入模板素材');
  for(const [id,hash] of Object.entries(t.fingerprints)){
    const a=old.assets.find(a=>a.id===id);
    check(a&&content(src,a)===hash,'模板源素材已变化，请重新核对');
    const slots=t.slots.filter(s=>s.asset===id);
    const generated=slots.some(s=>s.generated);
    check(slots.length?usable(a)&&!a.instructionsOnly:['产品外观','使用说明'].includes(a.role),'来源用途已变化');
    const item={...a,contentHash:hash};
    if(slots.length){
      item.library={key:t.key,ranges:slots.map(s=>[s.start,s.end])};
      if(generated){item.generated=true;item.role='可剪素材'}
    }
    plan.assets.push(item);
  }
  check(identity(src,old)===t.product,'原产品身份已改变');
  if(!dir)return;
  for(const a of plan.assets){
    copyFileSync(mediaFile(src,a.id).path,join(dir,'01-原素材',a.id),constants.COPYFILE_EXCL|constants.COPYFILE_FICLONE);
    check(content(dir,a)===a.contentHash,'复制校验失败');
  }
  const before=plan.revision++;
  savePlan(dir,plan,before);
  invalidateProject(dir);
}
function authorizeAssets(b,snapshot){
  const {dir,plan}=snapshot(b.id,'');
  if(b.recipe)check(identity(dir,plan)===b.recipe.product,'请核对同款产品外观图，其他产品不能继承此生产模板');
  const assets=plan.assets.filter(a=>!a.pendingRun&&['实拍','可剪素材','产品外观','使用说明','风格参考','配音','音乐','音效'].includes(a.role));
  check(assets.some(usable)||(!b.recipe&&b.groups.every(g=>g.need)&&assets.some(a=>a.role==='产品外观'&&a.kind==='image')),'请补充产品外观依据或可剪素材');
  b.scope.hashes=Object.fromEntries(assets.map(a=>[a.id,content(dir,a)]));
  b.scope.roles=Object.fromEntries(assets.map(a=>[a.id,a.role]));
  return assets.map(a=>a.id);
}
function scoped(b,dir,plan){
  return plan.assets.filter(a=>b.scope.assets.includes(a.id)).map(a=>{
    if(!b.scope.hashes)return a;
    check(b.scope.roles[a.id]===a.role&&content(dir,a)===b.scope.hashes[a.id],'素材内容或用途变化，请更新授权');
    return {...a,contentHash:b.scope.hashes[a.id]};
  });
}
function currentAudit(b){
  const rows=[],missing=Array.from({length:b.n},(_,i)=>i+1).filter(no=>!b.items.some(x=>x.no===no));
  for(const x of b.items){
    if(!x.id){missing.push(x.no);continue}
    const dir=archivedProject(x.id);
    if(!dir){missing.push(x.no);continue}
    const {plan}=readWorkspace(dir);
    const film=filmInfo(x.id,'latest')?.view;
    if(!film){missing.push(x.no);continue}
    const assets=plan.assets.map(a=>({...a,contentHash:content(dir,a)}));
    if(b.recipe){
      check(identity(dir,{...plan,assets})===b.recipe.product,'子任务产品外观依据已改变');
      inspectSlots(plan,film);
      checkSlots(b.recipe,{script:selectedScript(plan.workspace),shots:plan.shots});
    }
    for(const s of plan.shots)check(inLibrary(assets.find(a=>a.id===s.asset),s.offset,s.seconds),'镜头超出模板许可区间');
    rows.push(profile(x.no,plan.shots,selectedScript(plan.workspace),assets,plan.voice,film));
  }
  return {...audit(rows,b.variation,b.recipe?.baseline),missing,complete:rows.length===b.n};
}
export function requireBatchAudit(id){
  const ref=store().prepare('SELECT parent FROM batch_members WHERE child=?').get(id);
  if(!ref)return;
  const b=read(ref.parent);
  check(b.items.some(x=>x.id===id),'该条已被替换，请核对批次');
  const result=currentAudit(b);
  check(!b.recipe||result.complete,"请先完成所有模板工程再进行差异复核");
  const no=b.items.find(x=>x.id===id).no;
  check(!result.affected.includes(no),'本条未通过整批差异审核，请先修改重复项');
  check(!result.missing.includes(no),'请先核对当前工程');
}

function create(i) {
  check(
    Number.isInteger(i.n) &&
      i.n >= 1 &&
      i.n <= 500 &&
      ['样片审核', '精细审核', '自主制作'].includes(i.mode) &&
      ['一品多创', '多品同创', '素材混剪', '多市场本地化'].includes(i.type) &&
      valid(i.title, 40) &&
      valid(i.brief, 4000),
  );
  const skill = i.skill ? snapshotSkill(i.skill, i.skillRev) : null;
  const recipe=i.recipe?master(i.recipe):null;
  const variation=recipe?i.variation||'组合裂变':undefined;
  if(recipe)check(i.type==='一品多创'&&['组合裂变','开场测试','口播测试'].includes(variation),'请选择一品多创及有效变化方式');
  if(recipe&&i.library===true)importLibrary(recipe);
  const { project,directory } = createProject({ title: '批次 · ' + i.title, brief: i.brief, kind: 'montage' });
  if(recipe&&i.library===true)importLibrary(recipe,directory);
  const b = {
    directorVersion:2,recipe,variation,
    id: project.id,
    title: i.title,
    type: i.type,
    n: i.n,
    mode: i.mode,
    brief: i.brief,
    skill,
    phase: '素材',
    rev: 0,
    groups: [],
    items: [],
  };
  store().prepare('INSERT INTO batches VALUES(?,?,?)').run(b.id, 0, JSON.stringify(b));
  return b;
}
function request(b, snapshot) {
  const { token } = snapshot(b.id, '');
  remember(b.id, '', token, { page: 'assets' });
  enqueue(b.id, '', token, 'batch', 0);
}
function pending(b) {
  return b.items.filter((x) => x.state === '待设计' && (b.phase !== '样片' || x.sample)).slice(0, 5);
}
export function batchTicket(id) {
  const b = read(id);
  if(b.screening?.state==='audience'){
    const brief=audienceBrief(b.screening,b.director,b.market);
    return {batch:{phase:b.phase,screening:{state:'audience'},audienceBrief:brief,
      previousFrames:b.items.filter(x=>x.assessment?.insight).map(x=>x.assessment.creative.frames),
      instructions:'沿用 previousFrames 画面分类，返回 change={action:"batch",audienceReview}，禁止改稿'}};
  }
  if(b.screening?.state==='pending'){
    const {key,state,items,weights,round}=b.screening;
    return {batch:{type:b.type,phase:b.phase,market:b.market,director:b.director?{...b.director,experience:undefined,uses:undefined}:undefined,
      screening:{key,state,items:blindItems(items),weights,round},
      inventory:readWorkspace(archivedProject(id)).plan.assets.filter(a=>!b.scope||b.scope.assets.includes(a.id)).map(({id,name,kind,role,duration})=>({id,name,kind,role,duration})),
      instructions:proofGuide+(b.screening.context?criticInstructions:'')+'高难度动态镜逐镜提供 riskChecks，包含 shot（1起）、plan、reject。仅提交 review={key,contextId,rows}，逐条按编号核查原始证据。含 scene 时另填 baselineCheck、failureTest，禁止照抄创作描述。'}};
  }
  return {
    creativeSkill: b.skill,
    batch: {
      type: b.type,
      mode: b.mode,
      phase: b.phase,
      n: b.n,
      brief: b.brief,
      market:b.market,campaign:b.campaign,
      groups: b.groups,
      directorBrief:intake(readWorkspace(archivedProject(id)).plan.assets,b.brief,b.market),
      director:b.director,recipe:b.recipe,variation:b.variation,
      feedback:feedbackFor(archivedProject(id),readWorkspace(archivedProject(id)).plan),
      notes:productNotes(agentStore(),archivedProject(id),id,{...readWorkspace(archivedProject(id)).plan,workspace:{market:b.market}}),
      targets:pending(b).map(x=>b.recipe?{...x,variation:variation(x.no,b.variation,b.recipe)}:x),
      inventory:readWorkspace(archivedProject(id)).plan.assets.filter(a=>!b.scope||b.scope.assets.includes(a.id)).map(({id,name,kind,role,duration,library,generated})=>({id,name,kind,role,duration,library,generated})),
      screening:b.screening,
      experiments:b.feasibility?.tests,
      priorScripts:b.items.filter(x=>x.script).map(x=>[x.no,x.script]),
      templates:b.groups?.map(g=>g.need?variants(g.need,7):[]),
      instructions:'screening.replenish 内的编号要重新挖掘购买动机和新的证明路径，遵守模板锁定项，保留其他合格稿，禁止仅改标题。先检查 campaign 的组合缺口和补件优先级。待补件目标保留 waitingProof 的卖点与使用条件，补充授权实拍后提交 inventory 和新分镜。非模板商品允许缺画面的镜头留空 asset，必须写明动作与证据，转子任务逐镜授权。口播子任务单独对齐。批量授权仅用于本地，不授权云生成。有 recipe 时按模板锁定角色与证明，按 targets.variation 设计变化。仅取 inventory 允许区间。商品逐条提交 script 和 shots。screening.state 为 feasibility 时先提交 feasibilityReview={key,rows}。pending 单独提交 review={key,contextId,rows}，每行写 candidateId、countercheck 和 evidenceAsset，revise 只改未通过项，保留编号。',
      corrections: b.type === '一品多创' ? b.items.filter(x=>x.id && archivedProject(x.id)).slice(-5).flatMap(x=>{
        const {plan,config}=readWorkspace(archivedProject(x.id));
        const drift=sceneView(plan)?.shots.flatMap(s=>(s.memory||[]).map(e=>({
          no:x.no,group:x.group,text:'场景一致性',memory:[e]
        }))) || [];
        return [...drift,...craftView(plan,config,filmInfo(x.id,'latest')?.view).filter(r=>r.failures).map(r=>({no:x.no,group:x.group,text:r.text,memory:r.memory}))];
      }) : [],
      previous: b.items.filter((x) => x.id).map((x) => [x.no, x.id, x.opening]),
      scope: b.scope,
    },
  };
}
function applyDraft(b, x, d, dir, assets) {
  if(d.awaitingProof===true&&b.director?.version===2&&d.assessment?.request){
    x.state='待补实拍';
    x.assessment=d.assessment;
    x.waitingProof={script:d.script,shots:d.shots,strategy:d.strategy};
    return;
  }
  if (d.error) {
    check(valid(d.error));
    x.error = d.error;
    x.state = '异常';
    return;
  }
  const {plan,fingerprint,signature,shots,deferred}=prepareBatchDraft(b,x,d,assets);
  delete x.waitingProof;
  const child = createProject({
    title: b.title + ' · ' + String(x.no).padStart(3, '0') + ' ' + b.groups[x.group].name,
    brief: b.brief,
    kind: 'montage',
  });

  for (const a of plan.assets)
    copyFileSync(
      mediaFile(dir, a.id).path,
      join(child.directory, '01-原素材', a.id),
      constants.COPYFILE_FICLONE,
    );
  savePlan(child.directory, plan, -1);
  store().prepare('INSERT INTO batch_members VALUES(?,?)').run(child.project.id,b.id);
  Object.assign(x, {
    fingerprint,
    id: child.project.id,
    script:d.verdict?d.script:undefined,assessment:d.assessment,
    signature,
    opening: shots[0].text,
    state: d.script?.audio==='voice'?'待配音对齐':deferred?'待逐镜制作':b.mode === '精细审核' ? '待审分镜' : '排队',
    error: '',
  });
}
export function batchResult(row, input, message, snapshot) {
  const b = read(row.id),
    c = input.change;
  check(!b.paused && c?.action === 'batch');
  if (b.phase === '规划') {
    check(Array.isArray(c.groups) && c.groups.length && c.groups.length <= 50);
    const sourceAssets = snapshot(b.id,'').plan.assets;
    b.market=marketPlan(c.market,sourceAssets);
    const required=b.directorVersion&&sourceAssets.some(a=>['产品外观','使用说明'].includes(a.role));
    if(required)check(b.market,'请先核对批次本土市场依据');
    b.director=direct(c.director,sourceAssets,b.market,required);
    if(b.director&&b.directorVersion>=2){
      b.director.version=2;
      b.director.semanticReview=true;
      b.director.experience=motionHistory(agentStore(),taskVideoPreference(archivedProject(b.id))?.model||defaultVideoModel);
      b.director.discovery=discovery(b.director.facts);
    }
    if(b.recipe)check(c.groups.every(g=>g.need&&g.locations?.length),'成熟模板需要产品需求与使用环境');
    b.groups = c.groups.map(({ name, hook, count, need, craft, locations:settings }) => {
      check(valid(name, 30) && valid(hook) && Number.isInteger(count) && count > 0);
      const plan={workspace:{},shots:[],assets:sourceAssets};
      if(b.market)check(settings?.every(l=>l.market===b.market.country),'请核对批次调研与场景国家');
      if(craft) recordCraft(plan,{},null,'',craft,b.skill);
      return { name, hook, count, need:productTask(plan,b)?needProfile(need):undefined, locations:locations(settings,productTask(plan,b),sourceAssets), craft:plan.workspace.craft||[] };
    });
    check(b.groups.reduce((a, g) => a + g.count, 0) === b.n, '方向数量之和需等于批次数量');
    b.phase = '策略';
  } else {
    const list = pending(b),
      { dir, plan } = snapshot(b.id, '');
    const scope=scoped(b,dir,plan);
    const product=list.length&&list.every(x=>b.groups[x.group].need);
    if(product&&b.screening?.state==='audience'){
      check(!c.review&&!c.items&&c.audienceReview&&!c.feasibilityReview,'请单独提交消费者评估');
      screenBatch(b,null,scope,c.audienceReview);
      save(b);
      finish(row,row.token,message);
      request(b,snapshot);
      return;
    }
    if(product && b.screening?.state==='feasibility'){
      check(!c.review&&!c.items&&c.feasibilityReview,'试验结论需单独提交');
      screenBatch(b,null,scope,c.feasibilityReview);
      save(b);
      finish(row,row.token,message);
      request(b,snapshot);
      return;
    }
    if(product && b.screening?.state==='pending'){
      const reviewed=screenBatch(b,c.items,scope,c.review);
      if(!reviewed){
        save(b);
        finish(row,row.token,message);
        request(b,snapshot);
        return;
      }
      c.items=reviewed;
    }else if(product){
      if(c.inventory!==undefined){
        check(b.director?.version===2&&!b.screening,'补件请在新一轮批次分镜前提交');
        const extra=readInventory(c.inventory,scope);
        check(extra.length&&extra.every(r=>r.real&&r.range&&r.fit&&r.visible&&r.continuous&&r.condition),
          '请逐段核对授权范围内的本品实拍');
        b.director.inventory=[...extra,...b.director.inventory.filter(r=>!extra.some(n=>n.id===r.id&&n.role===r.role&&n.condition===r.condition))];
        check(b.director.inventory.length<=300,'请精简实拍清单');
      }
      check(Array.isArray(c.items)&&list.length===c.items.length&&list.every(x=>c.items.some(d=>d.no===x.no)));
      if(b.recipe)c.items=c.items.map(d=>expandRecipe(b.recipe,d,scope));
      screenBatch(b,c.items,scope,c.review);
      if(b.director?.semanticReview)b.screening.author=contextId(input.contextId,b.reviewContexts||[]);
      save(b);
      finish(row,row.token,message);
      request(b,snapshot);
      return;
    }
    check(
      list.length &&
        Array.isArray(c.items) &&
        c.items.length === list.length &&
        list.every((x) => c.items.some((d) => d.no === x.no)),
    );
    for (const x of list)
      try {
        applyDraft(
          b,
          x,
          c.items.find((d) => d.no === x.no),
          dir,
          scope,
        );
      } catch (e) {
        x.state = '异常';
        x.error = e.message.slice(0, 240);
      }
  }
  save(b);
  finish(row, row.token, message);
  for(const x of b.items.filter(x=>x.state==='待配音对齐'&&x.id&&!taskFor(x.id))){
    const child=snapshot(x.id,'');
    if(child.plan.voice)enqueue(x.id,'',child.token,'alignment',500);
  }
  if (pending(b).length) request(b, snapshot);
  pump(b.id);
}
async function pump(id) {
  if (active.has(id)) return;
  active.add(id);
  try {
    while (true) {
      const b = read(id),
        x = b.items.find((x) => x.state === '排队');
      if (!x || b.paused) break;
      const dir = archivedProject(x.id);
      let error = '',
        started = false;
      try {
        check(dir && !projectIsBusy(x.id), '工程已移动或正忙');
        check(!x.approved || x.approved === digest(readWorkspace(dir).plan), '已确认分镜发生变化');
        // Persist before starting local work. An interrupted build needs inspection, never a blind replay.
        x.state='装配中';
        x.buildPlan=digest(readWorkspace(dir).plan);
        save(b);
        markProject(dir, 'editing', '批量生成预览');
        started = true;
        await promisify(execFile)(process.execPath, [join(webRoot, 'scripts/story-build.mjs'), dir]);
        markProject(dir, 'ready', '批量预览已就绪');
        const {queueComparison}=await import('./workspace-api.mjs');
        queueComparison(x.id);
      } catch (e) {
        error = e.message.slice(-250);
        if (dir && started) markProject(dir, 'paused', '请检查分镜');
      }
      const latest = read(id),
        target = latest.items[x.no - 1];
      if(target?.id!==x.id)break;
      target.state = error ? '异常' : '待验收';
      target.error = error;
      save(latest);
    }
  } catch (e) {
    console.error('批次中止', e.message);
  } finally {
    active.delete(id);
  }
}
const reports=new Map();
function draftAudit(b){
  const key=b.id+'|'+b.rev;
  if(!reports.has(key)){
    if(reports.size>=8)reports.clear();
    reports.set(key,audit(b.items.filter(x=>x.id&&x.fingerprint).map(x=>x.fingerprint),b.variation,b.recipe?.baseline));
  }
  return reports.get(key);
}
export function recoverBatches(snapshot){
  for(const {body} of store().prepare('SELECT body FROM batches').all()){
    try{
      const b=JSON.parse(body);
      if(!archivedProject(b.id)||active.has(b.id))continue;
      let changed=false;
      for(const x of b.items.filter(x=>x.state==='装配中')){
        x.state='异常';
        x.error='装配中断，请核对已有工程后重试，原素材与云回执已保留';
        changed=true;
      }
      if(changed)save(b);
      const route=recovery(b);
      if(!b.paused&&b.scope?.localOnly)for(const x of b.items.filter(x=>x.id&&x.state==='待配音对齐'&&!taskFor(x.id))){
        const child=snapshot(x.id,'');
        if(child.plan.voice&&needsAlignment(child.plan)&&!child.plan.workspace.productionPaused&&!child.plan.workspace.runs?.some(r=>['running','reserved'].includes(r.state)))
          enqueue(x.id,'',child.token,'alignment',500);
      }
      if(!route)continue;
      const task=taskFor(b.id);
      if(pending(b).length&&!['pending','running','manual','reserved'].includes(task?.state))request(b,snapshot);
      if(route==='queue')pump(b.id);
    }catch(e){console.warn('批次恢复暂缓',e.message)}
  }
}
function stamp(b){
  return digest([b.variation,b.n,b.items.map(x=>[x.no,x.id,x.id&&reviewStamp(store(),x.id)])]);
}
async function reconcile(b){
  const key=stamp(b),report=await visualReport(store(),b);
  check(read(b.id).rev===b.rev&&key===stamp(b),'批次或审听状态已更新，请重新审核');
  if(!report.missing.length){
    const audit=currentAudit(b);
    report.pass=report.pass&&audit.complete&&!audit.blocked;
    report.engineeringConflicts=audit.blocked;
    report.affected=[...new Set([...report.affected,...audit.affected])];
  }
  const previous=store().prepare('SELECT body FROM batchChecks WHERE k=?').get(b.id);
  const old=previous&&JSON.parse(previous.body);
  const deliveredAt=report.pass&&old?.key===key?old.deliveredAt:undefined;
  store().prepare('INSERT OR REPLACE INTO batchChecks VALUES(?,?)').run(b.id,JSON.stringify({key,deliveredAt,pass:report.pass,affected:report.affected,at:Date.now()}));
  return report;
}
function view(b) {
  const stored=store().prepare('SELECT body FROM batchChecks WHERE k=?').get(b.id);
  const last=stored&&JSON.parse(stored.body);
  const audit=last&&last.key===stamp(b)?last:null;
  const map = new Map(listProjects().map((x) => [x.id, x]));
  const task = taskFor(b.id);
  const assets = readWorkspace(archivedProject(b.id)).plan.assets.map(({ name, role }) => ({ name, role }));
  return {
    ...b,
    batchReview:audit,audit:draftAudit(b),
    source: digest(readWorkspace(archivedProject(b.id)).plan.assets),
    assets,
    notice: task?.kind === 'batch' ? task.message : '',
    running: active.has(b.id),
    agent: task?.kind === 'batch' ? task.state : null,
    items: b.items.map((x) => {
      const p = map.get(x.id),
        rev = p?.versions.find((v) => v.id === 'latest')?.updatedAt;
      const delivered = p?.delivery?.files.find(
        (f) => dirname(f) === 'latest' && p.delivery.fileTimes[f] >= rev,
      );
      const verdict=delivered&&reviewState(store(),x.id),conflict=!!audit?.affected.includes(x.no);
      const child=x.id&&p&&!rev&&['待配音对齐','待逐镜制作'].includes(x.state)?readWorkspace(archivedProject(x.id)).plan:null;
      const waiting=child&&(needsAlignment(child)?'待配音对齐':child.shots.some(s=>!s.asset)?'待逐镜制作':'待确认装配');
      return {
        ...x,verdict,conflict,
        revision: rev,
        delivered,
        state: !x.id
          ? x.state
          : !p
            ? '已移走'
            : delivered
              ? deliveryState(verdict,conflict,audit?.pass,audit?.deliveredAt)
              : p.state === 'exporting'
                ? '导出中'
                : x.state === '排队'
                  ? x.state
                  : rev && (p.state === 'ready' || p.canRetryExport)
                    ? '待验收'
                    : x.state === '待验收'
                      ? '需检查'
                      : waiting||x.state,
      };
    }),
  };
}
async function requireVisual(id){
  const b=read(id),report=await visualReport(store(),b);
  check(report.pass&&b.rev===read(id).rev,'请先完成整批审听及视觉差异审核');
  const audit=currentAudit(b);
  check(audit.complete&&!audit.blocked,'请处理工程重复或缺失项');
}
export async function batchApi(req, res, url, { send, origin, readJson, snapshot }) {
  try {
    if (req.method === 'GET') {
      const id = url.searchParams.get('id');
      if (id) return send(res, 200, view(read(id)));
      return send(res, 200, {
        recipes:store().prepare('SELECT body FROM recipes ORDER BY rowid DESC').all().map(x=>JSON.parse(x.body))
          .filter(t=>archivedProject(t.source)).map(({key,name,version,slots,createdAt})=>({key,name,version,createdAt,count:slots.length})),
        skills: listSkills()
          .filter((s) => !s.disabled)
          .map(({ id, path, revision }) => ({ id, path, revision })),
        batches: store()
          .prepare('SELECT body FROM batches ORDER BY rowid DESC')
          .all()
          .map((r) => JSON.parse(r.body))
          .filter((b) => archivedProject(b.id))
          .map(({ id, title, n, phase, mode }) => ({ id, title, n, phase, mode })),
      });
    }
    if (req.method !== 'POST' || req.headers.origin !== origin)
      return send(res, 403, { error: '仅允许本机操作' });
    const i = await readJson(req),
      a = i.action;
    if(a==='heartbeat')return send(res,200,heartbeat(store(),i));
    if(['inspect','verdict','feedback'].includes(a)){
      const parent=store().prepare('SELECT parent FROM batch_members WHERE child=?').get(i.id)?.parent;
      if(parent&&a==='feedback'){
        check(read(parent).items.some(x=>x.id===i.id),'该版本已被替换，仅保留历史数据');
        await requireVisual(parent);
      }
      const result=await reviewAction(store(),i);
      if(parent&&a==='verdict'&&result.status==='pass'){
        const b=read(parent);
        if(b.items.length===b.n&&b.items.every(x=>x.id&&reviewState(store(),x.id)==='pass')){
          result.visual=await reconcile(b);
        }
      }
      return send(res,200,result);
    }
    if(a==='freeze'){
      const parent=store().prepare('SELECT parent FROM batch_members WHERE child=?').get(i.id)?.parent;
      if(parent){
        check(read(parent).items.some(x=>x.id===i.id),'旧条目已被替换');
        await requireVisual(parent);
      }
      return send(res,200,freeze(i,snapshot));
    }
    if (a === 'create') return send(res, 200, create(i));
    const b = read(i.id);
    check(b.rev === i.rev, '批次已更新，请刷新');
    if(a==='delivered'){
      const audit=view(b).batchReview;
      check(audit?.pass&&audit.key===i.auditKey,'必须先通过当前批次复核');
      await requireVisual(b.id);
      check(stamp(b)===audit.key,'复核记录已变更');
      store().prepare('UPDATE batchChecks SET body=? WHERE k=?').run(JSON.stringify({...audit,deliveredAt:audit.deliveredAt||Date.now()}),b.id);
      return send(res,200,view(b));
    }
    if(a==='resolveVisual')resolveVisual(store(),b,i);
    if(a==='visual'||a==='resolveVisual'){
      const report=await reconcile(b);
      return send(res,200,report);
    }
    if(a==='audit')return send(res,200,currentAudit(b));
    let ask = false;
    if (['extend', 'authorize'].includes(a))
      check(i.source === digest(readWorkspace(archivedProject(b.id)).plan.assets), '素材已改变，请刷新核对');
    if (a === 'extend') {
      check(b.scope && !active.has(b.id) && taskFor(b.id)?.state !== 'running');
      const before=new Set(b.scope.assets);
      b.scope.assets=authorizeAssets(b,snapshot);
      delete b.screening; delete b.feasibility;
      const more=b.items.filter(x=>x.state==='待补实拍');
      if(more.length&&b.scope.assets.some(id=>!before.has(id)&&b.scope.roles[id]==='实拍')){
        for(const x of more)x.state='待设计';
        ask=!b.paused;
      }
      save(b);
      if(ask)request(b,snapshot);
      return send(res, 200, view(b));
    }
    if (a === 'learn') {
      const x = view(b).items.find((x) => x.no === i.no);
      check(x?.delivered && x.revision === i.revision && b.skill && !x.learned);
      await requireVisual(b.id);
      approved(store(),x.id);
      const target = skill(b.skill.id);
      check(!target.disabled);
      const video = deliveryVideo(sectionDirectory(archivedProject(x.id), 'delivery'), x.delivered);
      check(video);
      const file = await importAsset(skillDir, basename(video.path), createReadStream(video.path));
      const latest = read(b.id);
      check(!latest.items[x.no - 1].learned);
      updateSkill({ action: 'upload', id: target.id, revision: target.revision }, file);
      latest.items[x.no - 1].learned = true;
      save(latest);
      return send(res, 200, view(latest));
    }
    if (a === 'revise') {
      check(
        valid(i.note) &&
          Array.isArray(i.items) &&
          i.items.length &&
          !b.paused &&
          !active.has(b.id) &&
          taskFor(b.id)?.state !== 'running',
      );
      const {items,batchReview}=view(b);
      check(new Set(i.items.map(x=>x.no)).size===i.items.length,'改稿条目重复');
      for (const entry of i.items) {
        const x = items.find((x) => x.no === entry.no);
        check(x && (x.state === '待验收'||x.verdict==='fail'||(x.conflict&&entry.auditKey===batchReview?.key)) && x.revision === entry.revision, '请重新选择最新预览');
        if(x.verdict==='fail'){
          const info=await reviewAction(store(),{id:x.id,action:'inspect'});
          check(info.key===entry.key&&info.verdict?.status==='fail','复核结论已更新');
        }
        b.items[x.no - 1] = {
          no: x.no,
          group: x.group,
          sample: x.sample,
          previous: x.id,
          note: i.note,
          state: '待设计',
        };
      }
      ask = true;
    } else if (a === 'plan') {
      check(['素材', '规划', '策略'].includes(b.phase) && taskFor(b.id)?.state !== 'running');
      b.phase = '规划';
      ask = true;
    } else if (a === 'authorize') {
      check(b.phase === '策略' || b.phase === '样片');
      if (b.phase === '策略') {
        check(
          Array.isArray(i.counts) &&
            i.counts.length === b.groups.length &&
            i.counts.every((n) => Number.isInteger(n) && n > 0) &&
            i.counts.reduce((a, n) => a + n, 0) === b.n,
        );
        b.groups.forEach((g, j) => {
          g.count = i.counts[j];
          for (let k = 0; k < g.count; k++)
            b.items.push({ no: b.items.length + 1, group: j, sample: k === 0, state: '待设计' });
        });
        b.phase = b.mode === '样片审核' ? '样片' : '制作';
      } else {
        const samples = view(b).items.filter((x) => x.sample);
        check(
          samples.every(
            (x) => x.revision && i.versions?.[x.no] === x.revision && ['待验收','待批审','可交付', '已交付'].includes(x.state),
          ),
          '请先审看所有最新样片',
        );
        for (const sample of samples) {
          const { plan, config, film } = snapshot(sample.id, 'latest');
          requireReviewed(plan,'film',film?.view);
          requireComparison(plan,film?.view,config);
          const problem = craftView(plan, config, film?.view).find(r=>r.unresolved.length);
          check(!problem, '样片 ' + sample.no + ' 有已发现但未复核的问题，请先处理 ' + (problem?.text || ''));
        }
        b.approved = i.versions;
        b.phase = '制作';
      }
      b.scope = {
        at: Date.now(),
        localOnly: true,
        phase: b.phase,
        assets: [],
      };
      b.scope.assets=authorizeAssets(b,snapshot);
      ask = !!pending(b).length;
    } else if (a === 'pause') {
      b.paused = true;
      cancelTask(b.id);
    } else if (a === 'resume') {
      check(taskFor(b.id)?.state !== 'running', '助手已领取');
      b.paused = false;
      ask = b.phase === '规划' || !!pending(b).length;
    } else if (a === 'approve' || a === 'retry') {
      const x = b.items.find((x) => x.no === i.no);
      check(x);
      if (a === 'approve') {
        check(x.state === '待审分镜');
        const plan = readWorkspace(archivedProject(x.id)).plan;
        check(plan.revision === i.revision);
        x.approved = digest(plan);
        x.state = '排队';
      } else {
        check(x.state === '异常' && taskFor(b.id)?.state !== 'running', '请等待当前任务完成后再重试');
        x.state = x.id ? (b.mode === '精细审核' ? '待审分镜' : '排队') : '待设计';
        ask = !x.id && !b.paused;
      }
    } else check(false);
    save(b);
    if (ask) request(b, snapshot);
    pump(b.id);
    send(res, 200, view(b));
  } catch (e) {
    send(res, 400, { error: e.message });
  }
}

export function prepareBatchDraft(b,x,d,assets){
  check(Array.isArray(d.shots) && d.shots.length > 0 && d.shots.length <= 100);
  const deferred=!b.recipe&&d.verdict&&assets.some(a=>a.role==='产品外观'&&a.kind==='image')&&d.shots.some(s=>!s.asset);
  const shots = d.shots.map(({ blocking, beat, lens, purpose, speaker, sound, text = '', asset, offset = 0, seconds, cue = '', originalSound = false,editing }) => {
    if(!asset&&deferred){
      check(!beat?.requiresReal,'请补充这一镜需要的同款实拍');
      return {editing,blocking,beat,lens,purpose,speaker,sound,text,asset:'',offset:0,seconds,cue,originalSound:false};
    }
    const a = assets.find((a) => a.id === asset);
    check(
      a &&
        ['实拍', '可剪素材'].includes(a.role) &&
        usable(a) &&
        (a.kind !== 'video' || offset + seconds <= a.duration + 0.001),
      '只能使用时长足够的实拍或可剪素材',
    );
    check(inLibrary(a,offset,seconds),'超出成熟模板已审核区间');
    return { editing, blocking, beat, lens, purpose, speaker, sound, text, asset, offset, seconds, cue, originalSound: !!originalSound };
  });
  const fingerprint=deferred?undefined:profile(x.no,shots,d.script,assets,d.voice);
  if(b.recipe){
    const f=comparePair(b.recipe.baseline,fingerprint,b.variation);
    check(f?.level!=='block','与母版冲突：'+f?.reason);
  }
  for(const prior of b.items){
    if(deferred||prior===x||!prior.id||!prior.fingerprint)continue;
    const conflict=comparePair(prior.fingerprint,fingerprint,b.variation);
    if(conflict?.level==='block')throw Error('与第 '+prior.no+' 条重复或测试变量冲突：'+conflict.reason);
  }
  const signature = deferred?undefined:digest(shots.map((s) => [s.asset, s.offset, s.seconds]));
  if (!deferred&&b.variation!=='口播测试'&&b.items.some((y) => y !== x && y.signature === signature)) {
    throw Error('画面序列和入点时长重复，请重新设计');
  }
  const plan = {
    version: 1,
    revision: 0,
    assets: assets.filter((a) => (d.verdict && (b.director?.facts.some(f=>f.asset===a.id)||b.director?.inventory.some(c=>c.id===a.id)||a.id===d.script?.trial?.decision.asset||a.id===d.verdict.evidenceAsset||a.id===d.mix?.id||shots.some(s=>s.editing?.fx?.id===a.id)||['产品外观','使用说明','风格参考'].includes(a.role)||(a.id===d.voice&&a.role==='配音'))) || shots.some((s) => s.asset === a.id)),
    shots: [],
    workspace: {director:b.director,batchChild:true,deferred:!!deferred,recipeKey:b.recipe?.key,market:b.market,strategy:d.strategy,productScript:d.verdict?d.script:undefined,need:b.groups[x.group].need,locations:b.groups[x.group].locations,productReview:true,craft:structuredClone(b.groups[x.group].craft||[])},
    voice: '',
    landscape: false,
  };
  if(d.verdict && d.script.trial)inheritEvidence(plan,b.feasibility.tests.find(t=>t.id===d.script.trial.id));
  change(plan, { action: 'draft', shots,mix:d.mix,voice:d.voice }, { kind: 'montage' });
  if(b.recipe){
    checkSlots(b.recipe,{script:d.script,shots:plan.shots});
    if(b.variation==='口播测试')check(d.voice&&d.script.audio==='voice','口播测试需要每条独立配音');
  }
  if(d.verdict){
    if(d.voice){
      check(plan.assets.some(a=>a.id===d.voice&&a.role==='配音'),'配音素材无效');
      plan.voice=d.voice;
    }
    recordReview(plan,{key:plan.workspace.editorial.key,rows:[d.verdict]});
    check(plan.workspace.editorial.state==='pass','分镜评审未通过');
  }
  if(d.craft) recordCraft(plan,{brief:b.brief},null,'',d.craft,b.skill);
  return {plan,fingerprint,signature,shots,deferred};
}
