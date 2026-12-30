import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {nextJob,stageOf,recovery,deliveryState,needsAlignment} from '../scripts/production-flow.mjs';
import {alignVoice} from '../scripts/edit-direction.mjs';
import {comparePair} from '../scripts/production-recipe.mjs';
import {initReview,recordOutcome,recordDecision,historyFor,learning,lessons,outcome} from '../scripts/final-review.mjs';
test('创意、审核、退回、制作和最终审听按事实推进',()=>{
 const w={feasibility:{tests:[{state:'pending'}]},pendingScripts:{},editorial:{phase:'draft',state:'pending'}};
 assert.equal(nextJob(w,'ideas'),'feasibility');
 w.feasibility.tests=[];
 assert.equal(nextJob(w,'feasibility'),'completeIdeas');
 delete w.pendingScripts;assert.equal(nextJob(w,'draft'),'editorial');
 w.editorial.state='revise';assert.equal(nextJob(w,null,{review:true}),'rewrite');
 w.editorial.state='pass';
 const plan={workspace:w,assets:[],shots:[{}]};
 const state=x=>stageOf(plan,x).phase;
 assert.equal(state({production:{live:{}}}),'receipt');
 assert.equal(state({approved:{script:true},production:{paused:true}}),'paused');
 assert.equal(state({film:{},comparison:{state:'pending'}}),'comparison');
 assert.equal(state({film:{},comparison:{state:'pass'}}),'confirm');
 const t={film:{},reviewAvailable:true};
 assert.equal(state(t),'review');
 assert.equal(state({...t,finalReview:{status:'fail'}}),'repair');
 assert.equal(state({...t,finalReview:{status:'pass'}}),'feedback');
});
test('无授权与暂停不恢复，已排队和待设计区分，未放行样片不扩批',()=>{
 const b={items:[{state:'待设计'}],phase:'样片'};
 assert.equal(recovery(b),undefined);b.scope={localOnly:true};assert.equal(recovery(b),undefined);
 b.items[0].sample=true;assert.equal(recovery(b),'design');
 b.items[0].state='排队';assert.equal(recovery(b),'queue');
 b.paused=true;assert.equal(recovery(b),undefined);
});
test('单条通过仍须全批通过，冲突项可退回',()=>{
 assert.equal(deliveryState('pass',false,false),'待批审');
 assert.equal(deliveryState('pass',true,false),'需检查');
 assert.equal(deliveryState('pass',false,true),'可交付');
 assert.equal(deliveryState('pass',false,true,true),'已交付');
 assert.equal(deliveryState('pending',false,true),'待审听');
});
test('配音总时长相同也要实测，每次改时点后失效',()=>{
 const p={workspace:{productScript:{audio:'voice'}},assets:[{id:'v',role:'配音',kind:'audio',duration:4}],shots:[{uid:'s',seconds:4,editing:{line:'abc'}}],voice:'v'};
 assert.equal(needsAlignment(p),true);
 alignVoice(p,{voice:'v',events:[{uid:'s',end:4,range:[.2,3],line:'abc'}]});
 assert.equal(needsAlignment(p),false);
 p.shots[0].editing.cue[0]=1;assert.equal(needsAlignment(p),true);
});
test('开场测试换配音或字幕必须退回',()=>{
 const a={spans:[['x',0,1],['y',0,2]],duration:3,voice:'voice',line:'hello',captions:'caption'};
 for(const key of ['voice','line','captions'])assert.equal(comparePair(a,{...a,spans:[['z',0,1],a.spans[1]],[key]:'changed'},'开场测试').level,'block');
});
test('投放记录保留，退回后排除出学习样本，实测指标分组',()=>{
 const db=new DatabaseSync(':memory:');initReview(db);
 const base=outcome({market:'PH',source:'TK',cohort:'A',days:2,views:1000,clicks:80,orders:5,starts:1000,held:300});
 recordDecision(db,'v',{status:'pass'});
 for(const days of [2,7])recordOutcome(db,'v','p',{...base,days});
 assert.equal(learning(db,'p')[0].ranked[0].days,7);
 recordDecision(db,'v',{status:'fail'});
 assert.equal(learning(db,'p').length,0);assert.equal(historyFor(db,'v').length,4);
 const rows=lessons([{...base,metric:'前三秒留存'},{...base,metric:'前三秒留存',held:800},{...base,metric:'完播'}]);
 assert.equal(rows[0].ranked[0].rate,.8);assert.equal(rows[1].ranked[0].rate,null);
 db.close();
});

import {prepareBatchDraft} from '../scripts/batches.mjs';
import {weights,screenBatch} from '../scripts/product-script.mjs';
import {locations} from '../scripts/scene-review.mjs';
import {changePlan,grip} from './handling-fixtures.mjs';
import {productionJob} from '../scripts/production-flow.mjs';
test('无可剪原片时从商品资料批次进入独立分镜，禁止说明图剪入和云任务重派',()=>{
  const assets=[{id:'product',role:'产品外观',kind:'image'},{id:'instruction',role:'使用说明',kind:'image'}];
  const location={market:'美国',person:'骑车人',place:'停车架',trigger:'下班取车',product:'黑色车锁',light:'路灯',layout:'车架靠右',camera:'头戴相机',basis:'双手开锁',avoid:'摆拍'};
  const need={situation:'下班取车',obstacle:'车锁扣住',mechanism:'钥匙转动解锁',proof:'锁扣松开',basis:'使用说明'};
  const x={no:1,group:0},b={type:'一品多创',items:[x],groups:[{need,locations:locations([location],true,assets)}]};
  const demo={operation:'transform',outcome:'changed',support:'documented',target:'车锁',pain:'锁住无法取车',benefit:'解锁取车',destination:'锁梁打开',counterexample:'锁梁仍卡住',basis:'使用说明'};
  const shots=[{seconds:2,beat:{effect:changePlan},blocking:{handling:grip,start:'锁住',end:'解锁',action:'转钥匙'}}];
  screenBatch(b,[{no:1,script:{demo},shots}],assets);
  const row={candidateId:'batch-1',countercheck:'核对锁梁与锁扣分离',evidenceAsset:'instruction',outcome:'changed',demoFits:true,outcomeVisible:true,noBackfire:true,outcomeEvidence:'锁扣张开，不再卡住',scores:weights,visible:true,credible:true,feasible:true,sync:true,distinct:true,evidence:'转动后锁扣松开',fix:'保留松开瞬间'};
  const [d]=screenBatch(b,null,assets,{key:b.screening.key,rows:[row]});
  const {plan,deferred}=prepareBatchDraft(b,x,d,assets);
  assert.ok(deferred);assert.equal(plan.workspace.editorial.state,'pass');
  assert.equal(plan.shots[0].asset,'');assert.equal(plan.workspace.runs,undefined);
  assert.throws(()=>prepareBatchDraft(b,x,{...d,shots:[{...shots[0],asset:'instruction'}]},assets));
  assert.equal(productionJob({live:{},next:{}},{op:'resume'}),undefined);
  assert.equal(productionJob({phase:'video',next:{status:'ready'}},{reviews:[{stage:'video'}]}),'production');
});
import {screenNotes} from '../scripts/product-continuity.mjs';
test('同因同建议反复出现后暂停沿用，跨市场需复核',()=>{
 const x={country:'PH',type:'lesson',condition:'画面',reason:'过暗',limit:'加亮'};
 const row={observations:[x]};
 assert.equal(screenNotes([row,row,row],'PH')[0].observations[0].retired,true);
 assert.equal(screenNotes([row],'MX')[0].observations[0].scope,'市场未匹配');
 assert.equal(screenNotes([row],'PH')[0].observations[0].limit,'加亮');
});
