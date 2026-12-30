import test from 'node:test';
import assert from 'node:assert/strict';
import {comparisonView,recordComparison,requireComparison} from '../scripts/film-comparison.mjs';
import {directBeat,paceDraft,sellingProfile} from '../scripts/selling-edit.mjs';

function fixture(){
  const plan={workspace:{need:{proof:'收纳后能合盖'}},assets:[{role:'风格参考',kind:'video',id:'ref',duration:5}],
    shots:[{uid:'a',beat:{role:'action'},seconds:4}]};
  const film={revision:'v1',simple:true,duration:4,clips:[{uid:'a',start:0,end:4}]};
  const input=()=>{
    const v=comparisonView(plan,film);
    return {key:v.key,watched:true,listened:true,rows:v.rows.map(({id})=>({id,uid:'a',range:[0,4],
      reference:{id:'ref',range:[0,5],evidence:'对照观察'+id},status:'pass',visible:true,supported:true,
      audible:false,requiresVoice:false,evidence:'当前观察'+id,reason:'模拟测试'}))};
  };
  return {plan,film,input};
}
test('接触点出画不能靠裁切修复，不能直接覆盖失败',()=>{
  const {plan,film,input}=fixture(),data=input();
  Object.assign(data.rows[2],{visible:false,box:[0,0,.2,.2]});
  const r=recordComparison(plan,film,data);
  assert.equal(r.state,'fail');
  assert.equal(r.repair,undefined);
  assert.throws(()=>recordComparison(plan,film,input()),/改判/);
  assert.throws(()=>requireComparison(plan,film),/逐项/);
});
test('参考时间和工程版本都需有效，缺声音判断不放行',()=>{
  const {plan,film,input}=fixture(),data=input();
  data.rows[0].reference.range=[2,6];
  assert.throws(()=>recordComparison(plan,film,data),/时间/);
  const missing=input();
  delete missing.rows[5].audible;
  assert.equal(recordComparison(plan,film,missing).state,'unknown');
  recordComparison(plan,film,input());
  requireComparison(plan,film);
  film.revision='v2';
  assert.throws(()=>requireComparison(plan,film),/逐项/);
  assert.throws(()=>recordComparison(plan,film,missing),/变更/);
});
test('重复修正自动停止，锁定镜头保持原样',()=>{
  const {plan,film,input}=fixture();
  function review(){
    const data=input();
    Object.assign(data.rows[0],{status:'fail',box:[.1,.2,.3,.4]});
    return recordComparison(plan,film,data);
  }
  plan.shots[0].locked=true;
  assert.equal(review().repair,undefined);
  plan.shots[0].locked=false;
  assert.equal(review().repair.edits[0].kind,'focus');
  assert.match(review().stop,/重复/);
});
test('不同卖点选择接合、体验或对比，预留结果时间且不动已配音工程',()=>{
  for(const [mode,focus] of [['fit','扣件合拢'],['experience','单手提袋'],['contrast','衣物前后']]){
    const presentation=sellingProfile({mode,focus,risk:'不要遮挡'});
    const d=directBeat({presentation},{},{role:'action',evidence:focus});
    assert.equal(d.mode,mode);
    assert.equal(d.focus,focus);
  }
  const shots=[{beat:{role:'pain'},seconds:4},{beat:{role:'result'},seconds:.5}];
  paceDraft(shots,{voice:true});
  assert.equal(shots[1].seconds,.5);
  paceDraft(shots,{});
  assert.deepEqual(shots.map(s=>s.seconds),[3,1.5]);
});
test('脚本承诺口播时环境声不能代替人声，手机看不清不能通过',()=>{
  const {plan,film,input}=fixture();
  plan.workspace.productScript={audio:'voice'};
  const data=input();
  for(const r of data.rows)Object.assign(r,{phoneClear:r.id!=='proof',notWeaker:true,audible:true,synced:true,voicePresent:true});
  const report=recordComparison(plan,film,data);
  assert.deepEqual(report.rows.filter(x=>x.status==='fail').map(x=>x.id),['proof','sound']);
});
test('只把脏污推到边缘时即使可见也不允许当作吸附成功或靠放大修复',()=>{
  const {plan,film,input}=fixture();
  plan.workspace.productScript={audio:'ambient',demo:{outcome:'retained'}};
  const data=input();
  for(const r of data.rows)Object.assign(r,{phoneClear:true,notWeaker:true});
  Object.assign(data.rows.find(r=>r.id==='proof'),{outcome:'relocated',outcomeVisible:true,
    noBackfire:true,outcomeEvidence:'污垢堆在了尽头',box:[.2,.2,.3,.3]});
  const report=recordComparison(plan,film,data);
  assert.equal(report.state,'fail');
  assert.equal(report.repair,undefined);
});
