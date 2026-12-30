import test from 'node:test';
import assert from 'node:assert/strict';
import {change} from '../scripts/workspace-model.mjs';
import {trialBrief} from '../scripts/demo-feasibility.mjs';
import {recordReview,reviewBrief,weights,scriptPrompt} from '../scripts/product-script.mjs';
const context={kind:'context',condition:'干燥轨道，无油脂',logic:'只换厨房窗边，仍然是同样凸轨',method:'检查手指与窗框间隙，保留轨道两边'};
function candidate(kind='context'){
  const target=kind==='effect'?'黏附油灰':'厨房干灰';
  const demo={operation:'transfer',outcome:'removed',support:'inferred',target,pain:'抹布难进窄缝',benefit:'补擦轨根',destination:'轨根灰痕减少',counterexample:'脏污堆到尽头',basis:'商品说明只展示普通凸轨'};
  return {title:target,detail:'短拉，保留前后对照',rank:[5,5,5,4],script:{demo},
    experiment:kind==='context'?context:{kind,condition:'厨房油灰',logic:'需要验证特殊污渍',method:'保持相同用力与同一范围，检查末端'},
    locations:[{market:'菲律宾',person:'家庭用户',place:'厨房推拉窗',trigger:'收拾厨房',product:'开槽擦垫',light:'日光',layout:'窗轨在左侧',camera:'固定手机',basis:'家庭清洁',avoid:'摆拍'}],
    need:{situation:'厨房收拾',obstacle:'轨根积灰',mechanism:'单槽跨轨擦动',proof:'轨根灰痕变浅',basis:'本品操作图'}};
}
const plan=()=>({revision:1,workspace:{brief:'TK 带货'},shots:[],assets:[{id:'manual',role:'使用说明',kind:'image'}]});
const submit=(p,...candidates)=>change(p,{action:'ideas',candidates,variationCount:candidates.length});
const inspect=(p,row)=>{
  const b=trialBrief(p);
  return change(p,{action:'feasibility',review:{key:b.key,rows:[{id:b.tests[0].id,reason:'核查操作范围',limit:'仅干灰',...row}]}});
};
const limited={state:'limited',asset:'manual',compatible:true,noBackfire:true,sameUse:true,noNewClaim:true,observation:'说明图展示凸轨上方正常握持'};
const review={countercheck:'检查灰印两边排除推移',evidenceAsset:'manual',scores:weights,visible:true,credible:true,feasible:true,sync:true,distinct:true,demoFits:true,outcomeVisible:true,noBackfire:true,outcome:'removed',outcomeEvidence:'保留两侧及终点',evidence:'同一窄轨',fix:'保持角度'};
test('未列出的同用途场景可限范围入围，不能代替脚本审核或宣称实测',()=>{
  const p=plan(),w=p.workspace;
  change(p,{action:'ideas',ideas:[{...candidate(),rank:[1,4,4,4]}]});
  assert.equal(w.ideas.length,0);
  assert.equal(trialBrief(p).tests[0].state,'pending');
  assert.throws(()=>change(p,{action:'draft',shots:[]}),/试验/);
  inspect(p,{...limited,rank:[4,4,4,4]});
  const s=w.ideas[0].script;
  assert.equal(s.demo.support,'inferred');
  assert.match(scriptPrompt(s,{role:'action',evidence:'轨根'},true),/仅干灰/);
  assert.throws(()=>change(p,{action:'choose',index:0}),/独立评审/);
  const q=structuredClone(p);
  recordReview(q,{key:q.workspace.editorial.key,rows:[{...review,candidateId:w.ideas[0].candidateId}]});
  assert.equal(q.workspace.editorial.state,'revise');
  recordReview(p,{key:w.editorial.key,rows:[{...review,candidateId:w.ideas[0].candidateId,withinScope:true}]});
  p.assets[0].role='待分类';
  assert.throws(()=>change(p,{action:'choose',index:0}),/依据/);
});
test('特殊功效不能用静态外观或参考片证明，补同款实拍后可重验，原证据不重复试',()=>{
  const p=plan(),w=p.workspace;
  submit(p,candidate('effect'));
  assert.throws(()=>inspect(p,limited),/同用途/);
  const verified={...limited,state:'verified',sameProduct:true,outcome:'removed',asset:'video',range:[0,2]};
  inspect(p,{state:'hold'});
  const retry={action:'retest',id:trialBrief(p).tests[0].id};
  assert.throws(()=>change(p,retry),/新增/);
  p.assets.push({role:'实拍',kind:'video',id:'video',duration:3});
  change(p,retry);
  const clone=structuredClone(p);
  clone.assets[1].role='风格参考';
  assert.throws(()=>inspect(clone,verified),/依据已改变/);
  assert.throws(()=>inspect(p,{...verified,range:[0,4]}),/起止/);
  inspect(p,{...verified,observation:'同款轨根末端未堆积，薄层变淡',limit:'仅限演示条件下的薄层'});
  assert.equal(w.ideas[0].script.trial.state,'verified');
  assert.equal(w.trialHistory.length,2);
  assert.equal(w.editorial.state,'pending');
});
test('试验未通过不影响合格方向，重复提交保留失败记忆，条件变化可重试',()=>{
  const p=plan(),a=candidate('effect'),b=candidate();
  b.script.demo.support='documented';
  submit(p,a,b);
  inspect(p,{state:'rejected'});
  assert.equal(p.workspace.ideas.length,1);
  assert.equal(p.workspace.feasibility.shortfall,1);
  submit(p,a,b);
  assert.equal(trialBrief(p).tests[0].state,'rejected');
  a.experiment.condition='仅测试预处理后的浮灰';
  submit(p,a,b);
  assert.equal(trialBrief(p).tests[0].state,'pending');
});
test('有明确冲突不安排试验，资料不确定的其他品类保留验证卡',()=>{
  const p=plan(),a=candidate('conflict'),b=candidate('effect');
  b.script.demo={...b.script.demo,operation:'fit',outcome:'engaged',target:'折叠车架',benefit:'固定车锁',pain:'收纳不便',destination:'锁扣贴合',counterexample:'卡扣松动',support:'unknown'};
  b.experiment={kind:'effect',condition:'折叠后使用',logic:'核对车架尺寸',method:'对照闭锁与打开'};
  submit(p,a,b);
  assert.deepEqual(trialBrief(p).tests.map(t=>t.state),['rejected','pending']);
});
import {screenBatch} from '../scripts/product-script.mjs';
test('批量先完成试验再独立审核，限定结论传给子脚本',()=>{
  const x=candidate(),b={type:'一品多创',items:[{no:1,group:0}],groups:[{need:x.need,locations:x.locations}]};
  const assets=plan().assets;
  screenBatch(b,[{no:1,shots:[{seconds:2}],script:x.script,experiment:x.experiment}],assets);
  assert.equal(b.screening.state,'feasibility');
  screenBatch(b,null,assets,{key:b.screening.key,rows:[{id:b.feasibility.tests[0].id,...limited,reason:'限定原用途',limit:'仅演示干灰'}]});
  assert.equal(b.screening.state,'pending');
  const done=screenBatch(b,null,assets,{key:b.screening.key,rows:[{...review,candidateId:'batch-1',withinScope:true}]});
  assert.equal(done[0].script.trial.state,'limited');
});

import {activeRules} from '../scripts/selling-edit.mjs';
import {recordCraft,craftView} from '../scripts/creative-review.mjs';
import {assist,planning,rememberProduct,productNotes} from '../scripts/product-continuity.mjs';
import {DatabaseSync} from 'node:sqlite';
import {agentResult} from '../scripts/agent-result.mjs';

test('试验前不把缺正文的备选送审，重新排序后技能只跟随原候选',()=>{
  const p=plan(),w=p.workspace,a={...candidate(),candidateId:'new'},b=candidate();
  b.candidateId='other';
  b.script.demo={...b.script.demo,support:'documented',pain:'卡扣打不开',target:'卡扣缝隙',benefit:'打开锁扣'};
  b.rank=[4,4,4,4];
  delete b.detail;
  change(p,{action:'ideas',candidates:[b,a],variationCount:1});
  assert.deepEqual(w.ideas,[]);
  const skill={name:'对比',version:1,rules:[{id:'a',text:'局部对照',generate:'比较'}]};
  const item={rule:'a',reason:'使用方式对比'};
  assert.throws(()=>recordCraft(p,{},null,'',[{...item,idea:0}],skill),/candidateId/);
  recordCraft(p,{},null,'',[{...item,candidateId:'new'}],skill);
  inspect(p,limited);
  assert.equal(w.ideas[0].candidateId,'new');
  assert.equal(activeRules(w).length,0);
  w.selected=0;
  assert.equal(activeRules(w).length,1);
  assert.ok(craftView(p).some(x=>x.rule==='a'));
});
test('本品证据不能来自生成任务，历史经验不能直接批准新项目',()=>{
  const p=plan(),a=candidate(),db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE product_notes(project TEXT PRIMARY KEY,product TEXT,at INTEGER,body TEXT)');
  p.assets.push({id:'product',role:'产品外观',contentHash:'aaa',kind:'image'});
  submit(p,a);
  inspect(p,limited);
  rememberProduct(db,'','first',p);
  const q=plan();
  q.assets.push({...p.assets[1],id:'other'});
  assert.equal(productNotes(db,'','next',q).length,1);
  submit(q,a);
  assert.equal(q.workspace.feasibility.tests[0].state,'pending');
  q.assets[1].contentHash='bbb';
  assert.equal(productNotes(db,'','next',q).length,0);
  q.assets[0].generated=true;
  assert.throws(()=>inspect(q,limited),/依据/);
  db.close();
});
test('协助可去重和暂缓，生成素材不可冒充补拍，补资料不会自动通过',()=>{
  const p=plan(),x={kind:'effect',question:'实际能否吸水',reason:'未见吸水后状态',minimum:'同款抬起后特写',alternative:'只演示贴合'};
  assist(p,[x,x]);
  assert.equal(planning(p).needs.length,1);
  const {id}=planning(p).needs[0];
  p.assets.push({id:'fake',role:'实拍',generated:true});
  assert.throws(()=>assist(p,[{id,state:'provided',asset:'fake'}]),/原始/);
  assist(p,[{id,state:'defer'}]);
  assert.equal(planning(p).needs.length,0);
  assist(p,[{id,state:'provided',asset:'manual'}]);
  assert.equal(p.workspace.ideaVerdict,undefined);
});
test('监听桥保留评审字段，宿主不能覆盖项目和租约',()=>{
  const fields={editorialReview:{},feasibilityReview:{},comparison:{},skippedRules:[],assistance:[]};
  const result=agentResult({id:'one',lease:'first'},{...fields,action:'result',id:'two',lease:'second'});
  assert.deepEqual(result,{...fields,action:'result',id:'one',lease:'first'});
});
test('缺少入围正文时只补入围者，旧轮次不能回写',()=>{
  const p=plan(),a={...candidate(),candidateId:'one'};
  change(p,{action:'ideas',candidates:[{...a,detail:''}],variationCount:1});
  inspect(p,limited);
  const {key}=p.workspace.pendingScripts;
  const op={action:'completeIdeas',ideas:[a],key};
  assert.throws(()=>change(p,{...op,key:'old'}),/编号/);
  change(p,op);
  assert.equal(p.workspace.editorial.state,'pending');
  assert.throws(()=>change(p,op),/编号/);
});

test('独立审核不发初评分，错编号、照抄反例和引用参考片不能过审',()=>{
  const p=plan(),w=p.workspace;
  submit(p,candidate());
  inspect(p,{...limited,rank:[4,4,4,4]});
  const key=w.editorial.key,idea=w.ideas[0];
  const blind=reviewBrief(p,true);
  assert.equal(blind.selection,undefined);
  assert.equal(blind.items[0].script.trial.decision.rank,undefined);
  assert.ok(idea.script.trial.decision.rank);
  const row={...review,candidateId:idea.candidateId,withinScope:true};
  assert.throws(()=>recordReview(structuredClone(p),{key,rows:[{...row,candidateId:'other'}]}),/编号/);
  for(const bad of [{countercheck:idea.script.demo.counterexample},{evidenceAsset:'ref'}]){
    const q=structuredClone(p);
    recordReview(q,{key,rows:[{...row,...bad}]});
    assert.equal(q.workspace.editorial.state,'revise');
  }
});

import {routeRepair} from '../scripts/scene-review.mjs';
test('同版重复审核不消耗换拍次数，不同版连续失败要求换策略，通过后重置',()=>{
  const history=[];
  function review(key,verdict='fail'){
    const entry={uid:'shot',stage:'image',key,verdict,retain:['product']};
    routeRepair(history,entry);
    history.push(entry);
    return entry;
  }
  assert.match(review('v1').route,/局部/);
  assert.equal(review('v1').strategyChange,false);
  assert.equal(review('v2').strategyChange,true);
  review('v3','pass');
  assert.equal(review('v4').strategyChange,false);
});
