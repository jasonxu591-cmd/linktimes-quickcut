import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {motionHistory,recordMotion} from '../scripts/generation-experience.mjs';
import {commercial,appeal,productionRisk,chooseMix} from '../scripts/campaign-plan.mjs';
import {sceneSpec} from '../scripts/director-checks.mjs';
const scene=sceneSpec({condition:'雨天骑行',claim:'structure',baseline:'背包拉链',check:'对照挡片覆盖范围',fallback:'平放展示',
  pitch:{form:'comparison',hook:'背包拉链露在外面',turn:'翻开另一侧的挡片',payoff:'挡片覆盖拉链'}});
const demo={operation:'display',target:'背包拉链',pain:'背包拉链打湿',benefit:'挡片覆盖拉链',destination:'挡片闭合',counterexample:'拉链暴露',basis:'拉链有挡片',support:'documented'};
const script={demo,scene};
test('区分关联观察和无关站点，空喊不给吸引力',()=>{
  const ref={topic:'objection',url:'https://example.org',observation:'背包拉链容易进水'};
  const value=refs=>commercial({script},refs);
  assert.ok(value([ref]).score>value([{...ref,observation:'鞋带材质'}]).score);
  assert.equal(value([ref,ref]).score,value([ref]).score);
  assert.equal(appeal(script).score,4);
  assert.ok(appeal({...script,scene:{...scene,pitch:{...scene.pitch,hook:'别划走'}}}).score<4);
});
test('改形式标签但画面相同不能入选',()=>{
  const row=(index,form)=>({index,score:75,reasons:[],assessment:{value:{},creative:{...appeal(script),form}}});
  const rows=[row(0,'故事'),row(1,'教程')];
  assert.equal(chooseMix(rows,2,()=>false).length,1);
  assert.match(rows[1].reasons[0],/叙事画面/);
});
test('同模型同动作动态审片按任务去重，样本不足不修正，技术错误与成片审核不计',()=>{
  const db=new DatabaseSync(':memory:');
  const {signature}=productionRisk(script);
  function add(i,verdict='fail',stage='image',state='complete'){
    const job={uid:'x',asset:'v'+i,model:'A',signature,dispatched:1,phase:'video',state,taskId:String(i)};
    recordMotion(db,{assets:[{id:job.asset,generated:true,kind:'video'}],workspace:{runs:[job],sceneReviews:[{at:2,asset:job.asset,uid:'x',stage,verdict}]}});
  }
  for(const i of [1,2,3,4,4])add(i);
  add(5,'unknown');add(6,'fail','film');add(7,'fail','image','failed');
  const read=(model='A',s=script)=>productionRisk(s,null,motionHistory(db,model)).experience;
  assert.deepEqual(read(),{model:'A',total:4,failures:4,delta:0});
  add(8);
  assert.equal(read().delta,2);
  assert.equal(read('B').total,0);
  assert.equal(read('A',{...script,scene:{...scene,hazards:['hands']}}).total,0);
  db.close();
});
test('完全不同的措辞与动机，两段同构仍淘汰',()=>{
 const make=(index,frames,beats)=>({index,reasons:[],score:80-index,assessment:{value:{motive:String(index),score:80},creative:{score:3,frames,beats},risk:{level:'低'}}});
 const a=make(0,['全景','开盖','倾倒'],['健身房','拧瓶盖','牛奶流下']);
 const b=make(1,['微距','开盖','倾倒'],['客厅','揭壶盖','茶水注入']);
 assert.equal(chooseMix([a,b],2,()=>false).length,1);
 assert.match(b.reasons[0],/画面重复/);
});
import {startAudience,audienceBrief,evaluateAudience,rubric} from '../scripts/audience-review.mjs';
import {agentResult} from '../scripts/agent-result.mjs';
test('跨产品同分需解释，消费判断只能绑定原票且不能越权改变项目',()=>{
 const items=['背包','雨披','头盔'].map(target=>({script:{...script,demo:{...demo,target}},assessment:{value:{},creative:appeal(script)}}));
 const pending=startAudience(items,2,'author-A');
 const packet=audienceBrief(pending,{facts:[]},{});
 const verdict={key:packet.key,contextId:'consumer-A',rows:packet.items.map(({id,demo:d})=>({id,
   path:{kind:'trust',reason:'实际操作能打消购买顾虑',claim:'本品有独立固定部件',test:'fact',reject:'展示的部件无法固定'},grades:Object.fromEntries(Object.keys(rubric).map(k=>[k,[3,d.target+'现场对照判断'+k]])),
   life:'雨天通勤容易淋湿',objection:'有车接送不太需要',swipe:'一直拍外包装就划走',visual:{opening:'大雨',action:'穿戴',ending:'特写'}}))};
 assert.throws(()=>evaluateAudience(pending,verdict,{}),/全部相同/);
 verdict.tieReason='三条都在第一秒交代暴雨，但结尾没有可分享的实测数据';
 assert.equal(evaluateAudience(pending,verdict,{}).length,3);
 assert.throws(()=>evaluateAudience(startAudience(items,2),verdict,{}),/过期/);
 const reply=agentResult({id:'sku',task:'original'},{action:'result',task:'tamper',id:'other',audienceReview:verdict});
 assert.equal(reply.task,'original');
 assert.equal(reply.id,'sku');
 assert.equal(reply.audienceReview.key,packet.key);
});
