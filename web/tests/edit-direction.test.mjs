import test from 'node:test';
import assert from 'node:assert/strict';
import {marketPlan,strategy} from '../scripts/market-plan.mjs';
import {setDirection,compileEdit,alignVoice} from '../scripts/edit-direction.mjs';
import {judge,weights} from '../scripts/product-script.mjs';

const m={country:'菲律宾',language:'菲律宾语',audience:'通勤用户',alternative:'手动扇风',objection:'是否便携',expression:'测试用本地表达'};
const ref={id:'ref',asset:'clip',range:[1,3],observation:'开场在车站'};
const src={country:m.country,date:'2025-01-01',url:'https://example.org/demo',id:'web',title:'测试占位',observation:'样例数据'};
test('无资料时明确是假设，参考片不能冒充市场调查，拒绝跨地区和越界时间',()=>{
  assert.equal(marketPlan(m,[]).status,'待验证假设');
  const assets=[{id:'clip',role:'风格参考',kind:'video',duration:3}];
  assert.equal(marketPlan({...m,sources:[ref]},assets).status,'仅参考片');
  assert.throws(()=>marketPlan({...m,sources:[{...ref,range:[1,4]}]},assets),/区间/);
  assert.throws(()=>marketPlan({...m,sources:[{...src,country:'日本'}]},assets),/市场/);
  assert.throws(()=>marketPlan({...m,sources:[{...src,url:'file:///x'}]},assets),/网页/);
});
test('创意追溯到市场观察，审核缺少本地化核验时退回',()=>{
  const market=marketPlan({...m,sources:[src]},[]);
  const d={pain:'等车很热',benefit:'随身送风',destination:'纸条扬起'};
  assert.throws(()=>strategy({refs:['X']},d,market),/来源/);
  const s=strategy({refs:['web']},d,market);
  assert.equal(market.status,'单站线索');assert.equal(s.status,'网页线索');
  const item={strategy:s,script:{audio:'ambient'}};
  const good={scores:weights,visible:true,credible:true,feasible:true,sync:true,distinct:true,evidence:'纸条扬起',fix:'保持距离'};
  assert.equal(judge([item],[good])[0].passed,false);
  assert.equal(judge([item],[{...good,marketCheck:'对应车站通勤顾虑'}])[0].passed,true);
});
const script={audio:'voice',line:'Ready? Pack light!'};
function create(){
  const p={assets:[{id:'v',role:'配音',kind:'audio',duration:5},{id:'m',role:'音乐',kind:'audio',duration:9},{id:'fx',role:'音效',kind:'audio',duration:1}],
    shots:[{uid:'a',speaker:'女声',sound:'提问',seconds:2,editing:{line:'Ready?',anchor:'打开箱子',cue:[.1,1.3],grade:{brightness:.02},fx:{id:'fx',at:.5,seconds:.4}}},
      {uid:'b',speaker:'女声',sound:'回答',seconds:3,editing:{line:'Pack light!',anchor:'合上箱盖',cue:[.5,2]}}]};
  setDirection(p,script,{mix:{id:'m',offset:1}});
  return p;
}
const input={voice:'v',events:[{uid:'a',line:'Ready?',range:[.2,1],end:1.5},{uid:'b',line:'Pack light!',range:[2,4.2],end:5}]};
test('按实测配音重排，保留气口、操作声和字幕时间，不平均拉伸',()=>{
  const p=create();
  alignVoice(p,input);
  setDirection(p,script,{});
  const rows=compileEdit(p,script);
  assert.deepEqual(rows.map(r=>[r.start,r.end,r.subStart,r.subEnd]),[[0,1.5,.2,1],[1.5,5,2,4.2]]);
  assert.equal(rows[0].gain,.22);
  assert.match(rows[0].filters[0],/brightness=0.02/);
  assert.equal(rows[0].fx.at,.5);
  p.voice='another';
  assert.throws(()=>compileEdit(p,script),/更换/);
});
test('拒绝漏词、错位、跨剪点及拆散连续动作',()=>{
  const p=create();
  assert.throws(()=>setDirection(p,{...script,line:'Ready?'},{}),/漏句/);
  const bad=structuredClone(input);
  bad.events[1].range=[1,3];
  assert.throws(()=>alignVoice(p,bad),/越过/);
  p.shots[1].reuseUid='a';
  assert.throws(()=>alignVoice(p,input),/连续/);
});
test('防止音乐过短、音效越界、过度调色及伪造实测素材',()=>{
  const p=create();
  assert.throws(()=>setDirection(p,script,{mix:{id:'m',offset:7}}),/范围/);
  const s=p.shots[0];
  s.editing.fx.at=3;
  assert.throws(()=>compileEdit(p,script),/范围/);
  s.editing.fx.at=0;s.editing.grade.contrast=3;
  assert.throws(()=>compileEdit(p,script),/范围/);
  s.editing.grade.contrast=1;s.asset='x';s.beat={requiresReal:true};
  p.assets.push({role:'实拍',id:'x',generated:true});
  assert.throws(()=>compileEdit(p,script),/实测/);
});
test('引导提示仅保留在非证明镜头，拒绝在效果上压字',()=>{
  const p=create();
  p.shots[1].editing.callout={position:'lower',text:'查看尺寸',arrow:true};
  assert.equal(compileEdit(p,script)[1].callout.text,'查看尺寸');
  p.shots[1].beat={demoProof:true};
  assert.throws(()=>compileEdit(p,script),/证明镜头/);
});

import {change} from '../scripts/workspace-model.mjs';
test('工作台按实测配音更新后必须重新评审，旧确认失效',()=>{
  const p=create();
  p.workspace={productScript:script,approvals:{script:'old',frames:'older'}};
  change(p,{action:'alignVoice',...input});
  assert.deepEqual(p.workspace.approvals,{});
  assert.equal(p.workspace.editorial.phase,'draft');
  assert.equal(p.workspace.editorial.state,'pending');
  assert.equal(p.shots[1].seconds,3.5);
});
