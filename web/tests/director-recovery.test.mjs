import test from 'node:test';
import assert from 'node:assert/strict';
import {corrections,historicalMatch} from '../scripts/free-review.mjs';
import {checkIdeaProof,pathOf} from '../scripts/creative-path.mjs';
import {directionPlan} from '../scripts/directing.mjs';

const motion={contact:'刮板接触案板上的面粉',change:'前缘面粉在接触后移动',trace:'远端仍有未动的薄粉',limit:'只演示接触处位移'};
const script={demo:{operation:'displace',support:'documented'},scene:{claim:'process',motion}};
const raw={kind:'trust',claim:'薄粉在接触后被拨开',test:'illustration',reason:'想确认刮板前端在起作用',reject:'未接触前粉层已移动'};
const watch={scope:'local',driver:'confidence',effectKey:'局部露底',route:'decision',resultType:'surface'};
test('跨越画面参照不会被误判为物理适配，尺寸和真实结果仍须证据',()=>{
 const classify=line=>pathOf(raw,{...script,line}).test;
 assert.equal(classify('刮板穿过圆心再抬起'),'illustration');
 assert.equal(classify('从参考线穿过一半就停住'),'illustration');
 for(const s of ['刮板能穿过狭缝','可以穿过标记线下的间隙','清除全部油污','一遍就干净','保证省力'])
   assert.notEqual(classify(s),'illustration');
 assert.equal(pathOf({...raw,test:'physical'},script).test,'physical');
});
test('两轮使用同一证据边界，改口播或推断成因不得继承局部示意',()=>{
 const item={assessment:{insight:{watch}},script:{...script,scene:{...script.scene,path:raw}}};
 assert.deepEqual(checkIdeaProof(item),[]);
 assert.ok(checkIdeaProof({...item,script:{...item.script,line:'彻底清除油污'}}).length);
 assert.ok(checkIdeaProof({...item,assessment:{insight:{watch:{...watch,inference:true}}}}).length);
});
test('失败实测稿不封死不同问题的高分局部演示，不能复制已入选或原样镜头',()=>{
 const h={watch:{...watch,scope:'measured'},frames:['异色','直推','露底'],pain:'需要翻新',benefit:'判断成因',target:'旧痕',score:52,appeal:3,reasons:['低分']};
 const demo={pain:'背面难够',benefit:'显示背面接触',target:'粉边'};
 const a={insight:{watch},creative:{frames:['背坡','直推','露底'],score:3.5},value:{score:94}};
 const match=(x,y)=>historicalMatch(x,demo,y,Object.is);
 assert.equal(match(a,h),false);
 assert.equal(match(a,{...h,reasons:[]}),true);
 assert.equal(match({...a,blocked:true},h),true);
 assert.equal(match({...a,creative:{...a.creative,frames:h.frames}},h),true);
});
test('不同产品可按历史分散探索，重复修复不再挤占新方向',()=>{
 const row={watch,score:92,appeal:3,round:1,id:'parent',pain:'封口难判断',reasons:['待核实'],reserve:true};
 const s={history:[row],round:1,target:5};
 const plan=directionPlan({scouting:s,ideas:[]});
 assert.equal(new Set(plan.assignments.map(x=>x.exploreResult)).size,6);
 assert.notEqual(plan.assignments[0].route,watch.route);
 assert.equal(corrections(s,[]).rescue[0].id,row.id);
 s.history.push({...row,id:'child',repairOf:row.id});
 assert.deepEqual(corrections(s,[]).rescue,[]);
});

import {auditBuyer,questions,proofGap,localSequence} from '../scripts/buyer-proof.mjs';
import {resolveScores,reviewDisputes,scriptPrompt} from '../scripts/product-script.mjs';
import {audienceBrief} from '../scripts/audience-review.mjs';
import {viewingGap} from '../scripts/creative-scout.mjs';

test('修复和二次修订保留原必要条件，不泄漏作者或原分',()=>{
 const item={candidateId:'repaired',script};
 const s={repairsPending:[{id:'repaired',source:'original'}],history:[{id:'original',score:98,
   pain:'柜下收纳空间小',benefit:'不用移动柜子就能折叠',watch:{boundary:'柜底净高受限'}}]};
 const p={directionVersion:4,items:[item],questions:questions(s,[item]),key:'round'};
 const b=audienceBrief(p,{facts:[]},{});
 assert.equal(b.items[0].buyerQuestion.condition,'柜底净高受限');
 assert.equal(b.items[0].proofBoard.contact,motion.contact);
 assert.doesNotMatch(JSON.stringify(b.items),/original|repaired|"score"/);
 const row={proofRead:{visible:true,solves:true,observation:'侧壁已经完成收拢',nextStep:'无需再腾出台面空间'}};
 assert.throws(()=>auditBuyer(p,item,row),/购买理由/);
 const w=auditBuyer(p,item,{...row,retention:{kept:false,why:'先搬开柜子才折叠'}});
 assert.match(viewingGap({insight:{watch:w}}),/丢失原购买理由/);
 assert.deepEqual(questions({history:[{id:'repaired',buyerQuestion:w.buyerQuestion}]},[item]),p.questions);
});
test('单有运动不代表兑现，旧评审票仍能读取',()=>{
 const p={directionVersion:4},item={script};
 assert.throws(()=>auditBuyer(p,item,{}),/静音/);
 assert.deepEqual(auditBuyer({directionVersion:3},item,{}),{});
 const w=auditBuyer(p,item,{proofRead:{visible:true,solves:false,observation:'碎屑被推向另一端',nextStep:'仍然无法从缝里拿出'}});
 assert.match(proofGap(w),/未解决购买问题/);
});
test('局部示意允许连续动作，不能先展示结果后仅摆拍',()=>{
 const s={...script,scene:{...script.scene,path:raw,baseline:'原先分散的干粉'}};
 const action={beat:{role:'action',effect:{expected:'change'}}},result={beat:{role:'result'}};
 assert.ok(localSequence(s,[result,action]).length);
 assert.ok(localSequence(s,[{beat:{role:'action',effect:{expected:'stable'}}},result]).length);
 assert.deepEqual(localSequence(s,[action,result]),[]);
 assert.deepEqual(localSequence(s,[{beat:{...action.beat,demoProof:true}}]),[]);
 const still=scriptPrompt(s,{role:'action',evidence:'轨迹'},true);
 assert.ok(still.includes(s.scene.baseline)&&!still.includes(motion.change));
});
test('同稿数字分歧采用中位数，新增证据否决不可被票数覆盖',()=>{
 const score=n=>({score:n,passed:n>=85,reasons:n>=85?[]:['总分不足 85']});
 const pass=resolveScores(score(82),score(86),{prior:91});
 assert.deepEqual(pass.readings,[91,86,82]);
 assert.equal(pass.decisionScore,86);
 assert.ok(pass.passed);
 assert.ok(!resolveScores(score(92),score(82),{prior:81}).passed);
 const veto={score:96,passed:false,reasons:['反例推翻主张']};
 assert.equal(resolveScores(veto,score(98),{prior:97}),veto);
 assert.equal(resolveScores(veto,score(98)),veto);
 const prev=[{phase:'ideas',scripts:[script],results:[{...score(84),index:0,candidateId:'a',evidenceKey:'x'}]}];
 const disputes=k=>reviewDisputes(prev,[{script}],[{...score(90),candidateId:'a',evidenceKey:k}]);
 assert.equal(disputes('x').length,1);
 assert.equal(disputes('y').length,0);
});

import {revisedProof} from '../scripts/product-demo.mjs';
test('局部变化前后构图不等于替代对照，竞品和实测仍需验证',()=>{
 const pair={...script,format:'comparison'};
 assert.equal(pathOf(raw,pair).test,'illustration');
 assert.equal(pathOf(raw,{...pair,line:'比竞品更快'}).test,'comparison');
 assert.equal(pathOf(raw,{...pair,after:'普通工具失败'}).test,'comparison');
 assert.notEqual(pathOf(raw,{...pair,line:'保证彻底清除'}).test,'illustration');
});
test('修复须有独立认可和新的证明画面，换开头不够',()=>{
 const parent={frames:['通勤','拉开背包','取出电脑']};
 const w={retention:{kept:true},proofRead:{visible:true,solves:true}};
 const a={creative:{frames:['出差','拉开背包','取出电脑']},insight:{watch:w}};
 assert.equal(revisedProof(a,parent),false);
 a.creative.frames[1]='从侧面独立开口取物';
 assert.equal(revisedProof(a,parent),true);
 w.retention.kept=false;
 assert.equal(revisedProof(a,parent),false);
 w.retention.kept=true;w.proofRead.solves=false;
 assert.equal(revisedProof(a,parent),false);
});
test('导演任务避开重复失败的动机与效果组合，继承未解决的问题',()=>{
 const h={watch:{driver:'control',route:'ritual',resultType:'move',proofRead:{solves:false,nextStep:'折好后仍放不进抽屉'}},reasons:['未兑现']};
 const plan=directionPlan({scouting:{history:[h,h],target:5}});
 assert.equal(plan.saturated.length,1);
 assert.ok(!plan.assignments.some(x=>x.exploreDriver==='control'&&x.exploreResult==='move'));
 assert.match(plan.assignments.find(x=>x.route==='ritual').shot,/抽屉/);
 assert.equal(new Set(plan.assignments.map(x=>x.opening)).size,6);
});

test('补稿任务遵守当前整批容量，避免重用满额路径、画面和结果',()=>{
 const ideas=['story','story','objection'].map((mode,i)=>({candidateId:'i'+i,
   assessment:{insight:{watch:{mode,route:i?'reveal':'handoff',resultType:'move'}}}}));
 const history=[{id:'i0',frames:['翻开包','取出电脑','桌面开机']}];
 const plan=directionPlan({ideas,scouting:{target:5,history}});
 assert.ok(plan.assignments.length>1);
 assert.ok(plan.assignments.every(x=>['outcome','sensory'].includes(x.mode)&&x.route!=='reveal'&&x.exploreResult!=='move'));
 assert.equal(plan.avoidPairs[0].ending,'桌面开机');
});

test('复核只裁决争议编号，旁稿的分差不改结论，新增事实否决仍记录',()=>{
 const low={passed:false,score:82,reasons:['总分不足 85']};
 const high={passed:true,score:92,reasons:[]};
 const veto={passed:false,score:90,reasons:['实证反驳卖点']};
 assert.equal(resolveScores(low,high),high);
 assert.equal(resolveScores(high,low),low);
 assert.equal(resolveScores(veto,low),veto);
 assert.equal(resolveScores(high,veto),veto);
 const both=resolveScores({...low,score:83},low,{type:'recommendation'});
 assert.deepEqual(both.readings,[82,83]);
 assert.equal(both.passed,false);
});
