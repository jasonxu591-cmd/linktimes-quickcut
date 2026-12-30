import {createInterface} from 'node:readline';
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

test('商品创意独立评审、保留合格项、退回重审和分镜门禁', { timeout: 45000 }, async (t) => {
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
  const fresh=(await post('/api/projects',{title:'通勤',kind:'creative',brief:'美国 TK 带货'},201)).project;
  const page='/api/workspace?id='+encodeURIComponent(fresh.id);
  const modify=async (body,status=200)=>post(page+'&action=change&token='+(await get(page)).token,body,status);
  let claim=()=>task({action:'continue',id:fresh.id});
  const location={market:'美国',person:'骑车人',place:'停车架',trigger:'下班取车',product:'黑色车锁',
    light:'路灯',layout:'车架靠右',camera:'头戴相机',basis:'双手开锁',avoid:'摆拍'};
  const task=body=>post('/api/workspace?action=agent',body);
  const need={situation:'下班取车',obstacle:'车锁扣住',mechanism:'钥匙转动解锁',proof:'锁扣松开',basis:'使用说明'};
  const idea={title:'取车',detail:'开锁',locations:[location],need};
  let submit=(ticket,value)=>task({...ticket,action:'result',message:'测试',...value});
  const cases=[
    ['停车架','锁梁','出发前解锁','钥匙转动','锁扣松开'],
    ['公寓车棚','车轮','防止车轮空转','锁梁穿过轮辐','轮辐被限位'],
    ['门口','背包','携带时装不进包','折叠收入袋内','背包正常合拢'],
    ['车库','支架','骑行中固定车锁','卡进车架','锁体固定在架上'],
    ['户外','防尘盖','钥匙孔裸露','扣上盖子','盖面完全闭合']
  ];
  const candidates=cases.map(([place,target,pain,action,benefit])=>({
    ...idea,title:pain,locations:[{...location,place}],rank:[5,4,4,4],
    need:{...need,situation:place,obstacle:pain,mechanism:action,proof:benefit},
    script:{demo:{...lock,target,pain,benefit,destination:benefit},opening:pain,reason:action,test:benefit}
  }));
  candidates.push({...candidates[0],title:'换标题'});
  candidates.push({...idea,title:'未验证车锁兼容性',rank:[4,4,4,4],script:{demo:{...lock,support:'inferred'}}});
  await submit(await claim(),{change:{action:'ideas',candidates,variationCount:5}});
  await modify({action:'choose',index:0},400);
  const bridge=spawn(process.execPath,[script('agent-listener'),fresh.id],{
    env:{...env,LINKTIMES_QUICKCUT_PORT:new URL(origin).port,LINKTIMES_QUICKCUT_AGENT_URL:''},
    stdio:['pipe','pipe','inherit']
  });
  t.after(()=>bridge.kill());
  const lines=createInterface({input:bridge.stdout})[Symbol.asyncIterator]();
  const receive=async event=>{
    const row=JSON.parse((await lines.next()).value);
    assert.equal(row.event,event,JSON.stringify(row));
    return row;
  };
  claim=async()=>(await receive('task')).ticket;
  submit=async(ticket,value)=>{
    bridge.stdin.write(JSON.stringify({action:'result',message:'测试',task:ticket.task,...value})+'\n');
    return receive('result');
  };
  const trial=await claim();
  assert.equal(trial.kind,'feasibility');
  const {key,tests}=trial.feasibilityBrief;
  assert.equal(tests.length,1);
  await submit(trial,{feasibilityReview:{key,rows:[{id:tests[0].id,state:'hold',reason:'没有车型适配依据',limit:'核查车架宽度'}]}});
  const status=(await get(page)).plan.workspace.feasibility;
  assert.equal(status.tests[0].state,'hold');
  assert.equal(status.pool,undefined);
  const review=async failed=>{
    const r=await claim();
    assert.equal(r.kind,'editorial');
    const {items,key}=r.editorialBrief;
    await submit(r,{editorialReview:{key,rows:items.map((item,i)=>({...good,candidateId:item.candidateId,countercheck:'排除位置遮挡 '+i,visible:i!==failed}))}});
  };
  await review(1);
  const rewrite=await claim();
  assert.equal(rewrite.kind,'rewrite');
  const ideas=rewrite.editorialBrief.items;
  assert.equal(ideas.length,5);
  ideas[1].script.opening='侧面看锁舌移动';
  await submit(rewrite,{change:{action:'ideas',ideas}});
  await review();
  await modify({action:'choose',index:0});
  await submit(await claim(),{change:{action:'draft',shots:[{seconds:2,beat:{effect:changePlan},blocking:{handling:grip,start:'锁住',end:'解锁',action:'转钥匙'}}]}});
  await modify({action:'approve',key:'script'},400);
  await review();
  await modify({action:'approve',key:'script'});
  const current=await get(page);
  await modify({action:'edit',uid:current.plan.shots[0].uid,text:'修改后的说明'});
  await modify({action:'approve',key:'script'},400);
  await review();
});
import {weights,screenBatch,judge,productScript,recordReview,startReview,requirePass} from '../scripts/product-script.mjs';
const lock={operation:'transform',outcome:'changed',support:'observed',target:'车锁',pain:'锁住无法取车',benefit:'解锁取车',destination:'锁梁打开',counterexample:'锁梁仍卡住',basis:'测试样片'};
const good={outcome:'changed',demoFits:true,outcomeVisible:true,noBackfire:true,outcomeEvidence:'锁扣张开，不再卡住',scores:weights,visible:true,credible:true,feasible:true,sync:true,distinct:true,evidence:'转动后锁扣松开',fix:'保留松开瞬间'};
const need={obstacle:'箱盖合不上',mechanism:'压缩袋排气',proof:'箱盖闭合'};
test('重复创意留高分，跨批拦截，失败两轮停止',()=>{
  const b={items:[{no:1,group:0},{no:2,group:0}],groups:[{need}]};
  const items=[{no:1},{no:2,shots:[{seconds:1}]}];
  for(let i=0;i<3;i++){
    items[0].shots=[{seconds:i+1}];
    screenBatch(b,items,[]);
    const done=screenBatch(b,null,[],{key:b.screening.key,rows:[{...good,scores:{...weights,hook:12}},good]});
    if(i===2){assert.match(done[0].error,/重复/);assert.ok(done[1].verdict)}
    else assert.equal(b.screening.state,'revise');
  }
  Object.assign(b.items[1],{id:'done',script:productScript(need)});
  screenBatch(b,[items[0]],[]);
  screenBatch(b,null,[],{key:b.screening.key,rows:[good]});
  assert.match(b.screening.results[0].reasons.join(),/已完成/);
});
test('核心证明、声音与版本均不可绕过',()=>{
  const script=productScript(need,{reference:'speech'},[{kind:'video',role:'风格参考'}]);
  const [r]=judge([{script}],[{...good,scores:{...weights,proof:15}}]);
  assert.equal(r.reasons.length,2);
  const plan={workspace:{ideas:[{need,script:productScript(need)}]},assets:[]};
  startReview(plan,'ideas');
  recordReview(plan,{key:plan.workspace.editorial.key,rows:[good]});
  requirePass(plan,'ideas',0);
  plan.workspace.ideas[0].script.after='另一个结果';
  assert.throws(()=>requirePass(plan,'ideas',0));
});
import {replaceDuplicates} from '../scripts/product-script.mjs';
test('重复稿自动换模板，保留已通过的原稿',()=>{
  const master={title:'行李收纳',need,script:productScript(need)};
  const plan={workspace:{ideas:[master,{...master,title:'换个标题'}]},assets:[]};
  startReview(plan,'ideas');
  recordReview(plan,{key:plan.workspace.editorial.key,rows:[good,good]});
  const next=replaceDuplicates(plan.workspace);
  assert.equal(next.ideas[0],master);
  assert.notEqual(next.ideas[1].script.format,master.script.format);
  assert.equal(next.ideas[1].script.after,master.script.after);
});
