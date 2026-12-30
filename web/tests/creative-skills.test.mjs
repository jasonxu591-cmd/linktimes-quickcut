import {changePlan,observedChange} from './handling-fixtures.mjs';
import {visual,grip,motion} from './handling-fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('skills are learned in batches, versioned and confined to one ticket', { timeout: 45000 }, async (t) => {
  const archive = mkdtempSync(join(tmpdir(), 'qc-skills-'));
  const env = { ...process.env, WORKFLOW_ARCHIVE: archive, LINKTIMES_QUICKCUT_PORT: '0' };
  const script = (name) => fileURLToPath(new URL('../scripts/' + name + '.mjs', import.meta.url));
  const child = spawn(process.execPath, [script('dashboard')], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(async () => {
    if (child.exitCode === null) {
      const end = once(child, 'close');
      child.kill();
      await end;
    }
    rmSync(archive, { recursive: true, force: true });
  });
  const origin = String((await once(child.stdout, 'data'))[0]).match(/http:\/\/127.0.0.1:\d+/)[0];
  const post = async (path, body, status = 200) => {
    const r = await fetch(origin + path, {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await r.json();
    assert.equal(r.status, status, JSON.stringify(data));
    return data;
  };
  const get = async (path) => (await fetch(origin + path)).json();
  const skills = '/api/skills';
  assert.equal((await fetch(origin + skills, { method: 'POST' })).status, 403);
  const make = (name) => post(skills, { action: 'create', name, goal: 'test' });
  let a = await make('A'),
    b = await make('B');
  const update = (s, action, more = {}, code = 200) =>
    post(skills, { action, id: s.id, revision: s.revision, ...more }, code);
  const simple = await post(skills, { action: 'create', name: '只填名称' });
  assert.equal(simple.versions[0].goal, '');
  const childSkill = await post(skills, {
    action: 'create',
    name: '子技能',
    parentId: simple.id,
    goal: '   ',
  });
  assert.equal(childSkill.versions[0].goal, '');
  const cleared = await update(b, 'edit', { name: 'B', goal: '' });
  assert.equal(cleared.versions.at(-1).goal, '');
  b = cleared;
  const file = join(archive, 'sample.mp4');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=size=64x64:duration=1', file]);
  const upload = await fetch(origin + skills + '?upload=1&name=test.mp4&id=' + a.id + '&revision=1', {
    method: 'POST',
    headers: { origin },
    body: readFileSync(file),
  });
  assert.equal(upload.status, 200);
  a = await upload.json();
  const learn = (action, input) =>
    JSON.parse(
      execFileSync(process.execPath, [script('skill-learning'), action], {
        env,
        input: JSON.stringify(input),
      }),
    );
  const second = await fetch(
    origin + skills + '?upload=1&name=second.mp4&focus=%20&id=' + a.id + '&revision=' + a.revision,
    { method: 'POST', headers: { origin }, body: readFileSync(file) },
  );
  assert.equal(second.status, 200);
  a = await second.json();
  const todo = learn('pending');
  assert.equal(todo.id, a.id);
  assert.equal(todo.samples.length, 2);
  for (const item of todo.samples) assert.match(item.focus, /自主分析/);
  const out = learn('analysis', {
    id: a.id,
    revision: a.revision,
    results: todo.samples.map((item, i) => ({
      sample: item.id,
      analysis: '0s',
      rules: i ? ['A1'] : [{text:'A1',range:[0,0.8],observed:'露槽',intent:'看清结构',
        applies:'轨道接合',vary:'角度',avoid:'虚构功能',generate:'短端朝向镜头',edit:'接触后切',fix:'恢复特写',test:'能辨凹口'}],
      ideas: i ? ['optional'] : [],
    })),
  });
  assert.equal(out.active, 1);
  assert.equal(out.ideas, 1);
  assert.equal(out.version, 2);
  await update(a, 'toggle', {}, 400);
  a = (await get(skills)).find((s) => s.id === a.id);
  assert.equal(a.versions.length, 2);
  assert.ok(a.samples.every((x) => x.state === 'done'));
  assert.equal((await get(skills + '?choices')).find((s) => s.id === a.id).count, 1);
  await update(b, 'accept', { rule: a.candidates[0].id, text: 'bad' }, 400);
  await update(a, 'analysis', { results: [] }, 400);
  await update(a, 'finishLegacy', { ids: [a.candidates[0].id] }, 400);
  const sub = (p, name, extra = {}, code) =>
    post(skills, { action: 'create', parentId: p.id, name, goal: 'test', ...extra }, code);
  const home = await sub(a, '家居', { copyRules: true, parentRevision: a.revision });
  assert.equal(home.versions[0].rules[0].text, 'A1');
  assert.equal(home.samples.length, 0);
  const rail = await sub(home, '窗槽');
  assert.equal(rail.versions[0].rules.length, 0);
  await sub(b, '家居');
  await sub(a, '家居', {}, 400);
  await sub({ id: 'missing' }, '失效', {}, 400);
  await update(a, 'edit', { parentId: rail.id, name: 'A', goal: 'test' }, 400);
  assert.equal((await get(skills + '?choices')).find((r) => r.id === rail.id).name, 'A › 家居 › 窗槽');
  const copy = await update(a, 'copy', { name: 'C', goal: 'new' });
  assert.equal(copy.samples.length, 0);
  assert.equal(copy.versions[0].rules.length, 1);
  const { project } = await post(
    '/api/projects',
    { title: 'skilltest', kind: 'creative', brief: 'demo' },
    201,
  );
  const api = '/api/workspace?id=' + encodeURIComponent(project.id);
  const task = (body) => post('/api/workspace?action=agent', body);
  const use = (data, s, code = 200) =>
    post(
      api + '&action=skill&token=' + data.token,
      { task: data.agent?.task, skill: s?.id, revision: s?.revision, page: 'assets' },
      code,
    );
  const data = await get(api);
  await use(data, a);
  a = await update(a, 'restore', { version: 1 });
  assert.equal(a.versions.at(-1).rules.length, 0);
  const ticket = await task({ action: 'continue', id: project.id });
  assert.equal(ticket.creativeSkill.rules[0].text, 'A1');
  await use(data, b, 409);
  await task({
    ...ticket,
    action: 'result',
    message: 'ok',
    craft: [{rule:ticket.creativeSkill.rules[0].id,reason:'展示接合'}],
    change: { action: 'ideas', ideas: [{ title: 'a', detail: 'b' }] },
  });
  const done = await get(api);
  assert.equal(done.craft.at(-1).observed,'露槽');
  await use(done, b);
  const consult = await task({ action: 'continue', id: project.id });
  assert.equal(consult.kind, 'consult');
  assert.equal(consult.creativeSkill.name, 'B');
  assert.deepEqual(consult.creativeSkill.rules, []);
  await post(
    '/api/workspace?action=agent',
    { ...consult, action: 'result', message: 'bad', change: { action: 'draft', shots: [] } },
    400,
  );
  await task({ ...consult, action: 'result', message: 'ok' });
  assert.equal((await get(api)).token, done.token);
  const saved = await post(api + '&action=skill&token=' + done.token, {
    task: (await get(api)).agent.task,
    quick: true,
    skill: rail.id,
    revision: rail.revision,
    page: 'ideas',
  });
  assert.equal(saved.state, 'reserved');
  assert.equal((await task({ action: 'continue', id: project.id })).available, false);
  await post(api + '&action=change&token=' + done.token, { action: 'choose', index: 0 });
  const next = await get(api);
  assert.equal(next.agent.creativeSkill.name, 'A › 家居 › 窗槽');
  await use(next, a);
  await use(next, null);
  const storyboard = await task({ action: 'continue', id: project.id });
  assert.equal(storyboard.creativeSkill, undefined);
  assert.equal(storyboard.craftChecks.at(-1).test,'能辨凹口');
  await task({...storyboard,action:'result',message:'复核',
    change:{action:'draft',shots:[{seconds:2,cue:'侧拍'}]},
    craft:[{id:done.craft.at(-1).id,shots:[0],stage:'script',verdict:'fail',evidence:'没露槽',cause:'起点太晚',fix:'恢复特写'}]});
  assert.equal((await get(api)).craft.at(-1).memory[0].fix,'恢复特写');

  const unlock={demo:{operation:'transform',outcome:'changed',support:'observed',target:'锁梁',pain:'取车受阻',benefit:'正常取车',destination:'锁扣松开',counterexample:'锁扣仍闭合',basis:'实拍片段'}};
  const auditUnlock={outcome:'changed',demoFits:true,outcomeVisible:true,noBackfire:true,outcomeEvidence:'转动钥匙后锁扣张开'};
  const reviewTicket=async take=>{
    const ticket=await take();
    assert.equal(ticket.kind,'editorial');
    const {weights,key}=ticket.editorialBrief;
    await task({...ticket,action:'result',message:'审核',editorialReview:{key,rows:[{...auditUnlock,candidateId:ticket.editorialBrief.items[0].candidateId,countercheck:'核对锁梁脱离轮辐',evidenceAsset:ticket.editorialBrief.sources[0]?.id,scores:weights,
      visible:true,credible:true,feasible:true,sync:true,distinct:true,evidence:'转动后锁扣松开',fix:'保留松开瞬间'}]}});
  };
  const fresh=(await post('/api/projects',{title:'通勤',kind:'creative',brief:'美国 TK 带货'},201)).project;
  const page='/api/workspace?id='+encodeURIComponent(fresh.id);
  const modify=async (body,status=200)=>post(page+'&action=change&token='+(await get(page)).token,body,status);
  const uploadClip=await fetch(origin+page+'&action=upload&name=test.mp4&role='+encodeURIComponent('实拍')+
    '&token='+(await get(page)).token,{method:'POST',headers:{origin},body:readFileSync(file)});
  assert.equal(uploadClip.status,200);
  const clip=(await uploadClip.json()).asset;
  const claim=()=>task({action:'continue',id:fresh.id});
  const location={market:'美国',person:'骑车人',place:'停车架',trigger:'下班取车',product:'黑色车锁',
    light:'路灯',layout:'车架靠右',camera:'头戴相机',basis:'双手开锁',avoid:'摆拍'};
  await task({...await claim(),action:'result',message:'提案',
    change:{action:'ideas',ideas:[{script:unlock,need:{situation:'下班取车',obstacle:'车锁扣住',mechanism:'钥匙转动解锁',proof:'锁扣松开',basis:'实拍片段'},title:'取车',detail:'开锁',locations:[location]}]}});
  await reviewTicket(claim);
  await modify({action:'choose',index:0});
  const draftTicket=await claim();
  assert.equal(draftTicket.scene.locations[0].place,'停车架');
  await task({...draftTicket,action:'result',message:'分镜',change:{action:'draft',
    shots:[{seconds:1,asset:clip,beat:{effect:changePlan},blocking:{handling:grip,start:'锁住',end:'解锁',action:'转钥匙'}}]}});
  await reviewTicket(claim);
  await modify({action:'approve',key:'script'});
  const pictures=await claim();
  const first=pictures.scene.shots[0];
  const check={...auditUnlock,effect:observedChange,content:'钥匙转动，锁扣解除',handling:motion,uid:first.uid,key:first.image.key,stage:'image',observed:{...location,mode:'ugc'},
    reality:{context:'inUse',framing:'incidental',background:'natural',surroundings:'可见停车架',viewpoint:'双手开锁，头戴机位'},visual,verdict:'pass',evidence:'核对第一人称视角',problems:['机位不可行']};
  await task({...pictures,action:'result',message:'发现偏差',sceneReviews:[check]});
  assert.equal((await get(page)).scene.shots[0].image.status,'fail');
  await modify({action:'approve',key:'frames'},400);
  await modify({action:'sceneReview',sceneReviews:[{...check,problems:[],recheck:'复核固定支架位置'}]});
  await modify({action:'approve',key:'frames'});
  const production=await claim();
  assert.equal(production.scene.shots[0].image.status,'pass');
  await task({...production,action:'result',message:'完成动作核验'});
  await post('/api/story?action=build&id='+encodeURIComponent(fresh.id)+'&revision='+(await get(page)).plan.revision,{});
  const compare=await claim();
  assert.equal(compare.kind,'comparison');
  const report=t=>({key:t.comparisonBrief.key,watched:true,listened:true,rows:t.comparisonBrief.rows.map(r=>({
    ...auditUnlock,id:r.id,uid:first.uid,range:[0,.9],visible:true,phoneClear:true,notWeaker:true,requiresVoice:false,audible:false,supported:true,
    status:'pass',evidence:'测试片段检查'+r.id,reason:'自动化流程测试'}))});
  const failed=report(compare);
  Object.assign(failed.rows[0],{status:'fail',box:[.2,.25,.3,.35]});
  await task({...compare,action:'result',message:'开场主体过小',comparison:failed});
  const repeat=await claim();
  assert.equal(repeat.kind,'comparison');
  assert.notEqual(repeat.comparisonBrief.key,compare.comparisonBrief.key);
  assert.ok(repeat.comparisonBrief.previous[0].repair.applied);
  await task({...repeat,action:'result',message:'已复核',comparison:{...report(repeat),recheck:'核对放大后的区域'}});
  assert.equal((await get(page)).comparison.state,'pass');

  const demo=(await post('/api/projects',{title:'逐镜联动',kind:'creative',brief:'TK 带货'},201)).project;
  const url='/api/workspace?id='+encodeURIComponent(demo.id);
  const take=()=>task({action:'continue',id:demo.id});
  const edit=async body=>post(url+'&action=change&token='+(await get(url)).token,body);
  await task({...await take(),action:'result',message:'方案',change:{action:'ideas',
    ideas:[{script:unlock,need:{situation:'下班取车',obstacle:'车锁扣住',mechanism:'钥匙转动解锁',proof:'锁扣松开',basis:'实拍片段'},title:'日常',detail:'回家',locations:[location]}]}});
  await reviewTicket(take);
  await edit({action:'choose',index:0});
  await task({...await take(),action:'result',message:'分镜',change:{action:'draft',
    shots:[0,1].map(i=>({seconds:1,beat:{effect:changePlan,insight:'展示步骤'+i,evidence:'操作进度'+i,cutReason:'独立角度'},blocking:{handling:grip,start:String(i),end:String(i+1),action:'转动'}}))}});
  await reviewTicket(take);
  await edit({action:'approve',key:'script'});
  const work=await take();
  const {uid,key}=work.production.next;
  const reserved=await task({...work,action:'result',message:'准备',
    change:{action:'production',op:'reserve',uid,key,prompt:'测试关键帧'}});
  const receipt={action:'production',run:reserved.production.live.run,uid,taskId:'fixture'};
  // PATH contains only a local fixture. This test cannot submit a cloud request.
  writeFileSync(join(archive,'linktimes'), `#!/bin/sh
[ "$1" = image ] && [ "$2" = create ] || exit 1
echo '{"data":{"scheduleId":"fixture"}}'
`,{mode:0o700});
  const launch=()=>execFileSync(process.execPath,[script('shot-submit'),demo.id,receipt.run],{
    env:{...env,PATH:archive,LINKTIMES_QUICKCUT_PORT:new URL(origin).port},stdio:'pipe'});
  assert.equal(JSON.parse(launch()).taskId,'fixture');
  assert.throws(launch);
  const poll=await get(url+'&action=poll&watch=shots');
  assert.equal(poll.production.rows[0].status,'running');
  assert.equal(poll.production.rows[1].status,'waiting');
  const png=execFileSync('ffmpeg',['-loglevel','error','-i',file,'-frames:v','1','-f','image2pipe','-vcodec','png','-']);
  const uploaded=await fetch(origin+url+'&action=upload&name=test.png&role='+encodeURIComponent('可剪素材')+
    '&token='+poll.token,{method:'POST',headers:{origin},body:png});
  await edit({...receipt,op:'complete',asset:(await uploaded.json()).asset});
  const verify=await take();
  assert.equal(verify.production.next.status,'review');
  await task({...verify,action:'result',message:'通过',sceneReviews:[{...check,uid,key:verify.scene.shots[0].image.key,problems:[]}]});
  const secondShot=await take();
  assert.equal(secondShot.production.next.index,1);
  assert.ok(secondShot.production.rows[0].sent[0].prompt.endsWith('测试关键帧'));
});
