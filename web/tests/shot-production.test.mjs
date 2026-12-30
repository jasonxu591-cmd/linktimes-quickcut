import {adoptTrial} from '../scripts/adopt-trial.mjs';
import {visual,grip,seen,motion} from './handling-fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {change,confirmed} from '../scripts/workspace-model.mjs';
import {sceneView,reviewScenes} from '../scripts/scene-review.mjs';
import {productionView,produce} from '../scripts/shot-production.mjs';

const location={mode:'ugc',market:'菲律宾',place:'厨房',person:'做饭的人',product:'锅铲',light:'窗光',
  layout:'灶台右侧',camera:'固定手机',trigger:'煎蛋',basis:'手持操作',avoid:'棚拍'};
function fixture() {
  const p={revision:0,shots:[],assets:['a','b','c','movie'].map(id=>({id,kind:id==='movie'?'video':'image',
    role:'可剪素材',duration:id==='movie'?5:0})),workspace:{route:'creative'}};
  change(p,{action:'ideas',ideas:[{title:'煎蛋',detail:'演示',locations:[location]}]});
  change(p,{action:'choose',index:0});
  change(p,{action:'draft',shots:[0,1,2].map(i=>({seconds:2,purpose:'动作'+i,reuseFrom:i===2?1:null,
    blocking:{handling:grip,start:'阶段'+i,end:'阶段'+(i+1),action:'翻动'}}))});
  change(p,{action:'approve',key:'script'});
  return p;
}
const view=p=>productionView(p);
function start(p,fix) {
  const {uid,key}=view(p).next;
  produce(p,{op:'reserve',uid,key,fix,prompt:'实际发送 '+uid});
  const run=view(p).live.run;
  const receipt={run,uid,taskId:'test-'+run};
  produce(p,{op:'dispatch',uid,run});
  produce(p,{op:'submitted',refs:view(p).live.inputs.ids,...receipt,prompt:view(p).live.planned,negative:'避免遮挡'});
  return receipt;
}
function finish(p,asset,fix) {
  produce(p,{op:'complete',...start(p,fix),asset});
}
function review(p,i,verdict='pass') {
  const s=sceneView(p).shots[i];
  reviewScenes(p,null,[{handling:p.shots[i].asset?{...motion,times:motion.times.map(t=>t+(p.shots[i].offset||0))}:seen,uid:s.uid,stage:'image',key:s.image.key,evidence:'对照灶台',observed:location,
    reality:{context:'inUse',framing:'incidental',background:'natural',surroundings:'一侧灶台可见',viewpoint:'手机放在灶台对面'},visual,verdict,problems:[],cause:'遮挡',fix:'调整位置',recheck:'确认无遮挡'}]);
}

test('一次只允许一个在途任务，重读后可续查，失败必须纠错，锁定不覆盖',()=>{
  let p=fixture();
  const second=view(p).rows[1];
  assert.throws(()=>produce(p,{...second,op:'reserve'}));
  const receipt=start(p);
  p=JSON.parse(JSON.stringify(p));
  assert.equal(view(p).live.taskId,receipt.taskId);
  assert.ok(view(p).rows[0].sent[0].prompt.includes(grip.contact));
  assert.match(view(p).rows[1].draft.video,/另留 2 秒/);
  assert.match(view(p).rows[2].draft.reuse,/无需另行生成/);
  assert.throws(()=>produce(p,{...second,op:'reserve'}));
  assert.throws(()=>produce(p,{...receipt,op:'failed',error:'超时'}));
  produce(p,{op:'pause'});
  produce(p,{...receipt,op:'complete',asset:'a'});
  assert.equal(view(p).rows[0].status,'review');
  review(p,0,'fail');
  assert.throws(()=>start(p,'局部修正'));
  produce(p,{op:'resume'});
  assert.throws(()=>start(p));
  finish(p,'c','局部修正');
  assert.ok(view(p).rows[0].sent.at(-1).prompt.includes('调整位置'));
  assert.equal(view(p).rows[0].attempt,2);
  review(p,0);
  assert.equal(view(p).next.index,1);
  const late=start(p);
  change(p,{action:'edit',uid:late.uid,locked:true});
  produce(p,{...late,op:'complete',asset:'b'});
  assert.equal(p.workspace.runs.at(-1).state,'detached');
  assert.equal(p.shots[1].frame,undefined);
});

test('逐镜审完才转视频，复用同一原片的后续区间，保留确认和单独复核',()=>{
  const p=fixture();
  finish(p,'a');
  assert.throws(()=>start(p));
  review(p,0);
  finish(p,'b');
  review(p,1);
  const reuse=offset=>produce(p,{...view(p).next,op:'reuse',offset});
  assert.throws(()=>start(p));
  reuse();
  assert.equal(p.shots[2].frame,'b');
  review(p,2);
  assert.equal(view(p).next,undefined);
  change(p,{action:'approve',key:'frames'});
  assert.equal(view(p).phase,'video');
  finish(p,'movie');
  assert.equal(confirmed(JSON.parse(JSON.stringify(p)),'frames'),true);
  assert.equal(view(p).next.index,0);
  review(p,0);
  finish(p,'movie');
  review(p,1);
  assert.throws(()=>reuse(4),/区间不足/);
  reuse();
  assert.equal(p.shots[2].offset,2);
  assert.equal(p.shots[2].asset,'movie');
  assert.equal(view(p).passed,2);
  review(p,2);
  assert.equal(view(p).passed,3);
  assert.equal(p.workspace.runs.length,4);
  assert.equal(confirmed(JSON.parse(JSON.stringify(p)),'frames'),true);
  change(p,{action:'edit',uid:p.shots[1].uid,seconds:1});
  assert.equal(confirmed(p,'frames'),false);
});

test('首镜复现：额外手写的悬空正轴虚焦提示词被拦，结构正确也不能代替生活感审核',()=>{
  const p=fixture();
  const {uid,key}=view(p).next;
  assert.throws(()=>produce(p,{op:'reserve',uid,key,prompt:'真实手机竖屏，窗外虚焦热带绿叶，刷子悬在轨道上方4厘米，正看窄端'}),/商品摆拍/);
  finish(p,'a');
  const s=sceneView(p).shots[0];
  const r={handling:seen,uid,stage:'image',key:s.image.key,visual,verdict:'pass',observed:location,problems:[],evidence:'结构正确且没有人脸'};
  assert.throws(()=>reviewScenes(p,null,[r]),/单独审查/);
  reviewScenes(p,null,[{...r,reality:{context:'unclear',framing:'display',background:'staged',
    surroundings:'左右灰粒均匀，背景虚焦',viewpoint:'正中央对称悬停'}}]);
  assert.equal(view(p).next.status,'repair');
  assert.equal(view(p).next.index,0);
  assert.equal(view(p).rows[1].status,'waiting');
});

test('暂停时仅首镜可独立试帧，未审和失败不可展示，修复后不启动下一镜',()=>{
  const p=fixture(), original=JSON.stringify(p.shots);
  produce(p,{op:'pause'});
  const submit=asset=>{
    const {uid,key}=view(p).rows[0];
    produce(p,{op:'trial',uid,key,location,blocking:p.shots[0].blocking,prompt:'翻动食物'});
    const {run,inputs,planned}=view(p).live;
    produce(p,{op:'dispatch',uid,run});
    produce(p,{op:'submitted',uid,run,refs:inputs.ids,prompt:planned,taskId:run});
    produce(p,{op:'complete',uid,run,taskId:run,asset});
    assert.ok(view(p).hidden.includes(asset));
    return planned;
  };
  const inspect=checks=>{
    const {run,uid,key}=view(p).trial;
    produce(p,{op:'inspectTrial',run,uid,review:{key,visual:checks,verdict:'pass',handling:seen,observed:location,
      reality:{context:'inUse',framing:'incidental',background:'natural',surroundings:'锅灶',viewpoint:'固定机位'},problems:[],evidence:'锅中翻炒'}});
  };
  submit('a');
  assert.throws(()=>inspect({}),/画面核验/);
  inspect({...visual,space:{status:'fail',evidence:'锅铲出画'}});
  assert.equal(view(p).trial.status,'fail');
  assert.match(view(p).trial.fix,/拉远机位/);
  assert.throws(()=>submit('b'),/局部修订/);
  const originalRun=p.workspace.runs[0];
  // Simulate a second, independently imported candidate for the evidence check.
  p.workspace.runs.push({...originalRun,run:'other',asset:'b',trial:{...originalRun.trial,reviews:[]}});
  inspect({...visual,fit:{status:'unclear',evidence:'被挡'}});
  assert.equal(view(p).trial.status,'unknown');
  inspect(visual);
  assert.equal(view(p).trial.status,'pass');
  assert.deepEqual(view(p).hidden,['a']);
  assert.equal(view(p).next,undefined);
  assert.equal(JSON.stringify(p.shots),original);
  const {uid,key,run}=view(p).trial;
  const input={uid,key,run,recheck:'动作与后镜接续'};
  const before=structuredClone(p);
  assert.throws(()=>adoptTrial(p,view(p),{...input,key:'stale'}),/审核/);
  assert.throws(()=>adoptTrial(p,view(p),{...input,shots:[{uid,blocking:{...p.shots[0].blocking,start:'换手'}}]}),/起始/);
  assert.deepEqual(p,before);
  adoptTrial(p,view(p),input);
  assert.equal(view(p).rows[0].status,'pass');
  assert.equal(view(p).rows[1].reference,'b');
  assert.equal(view(p).rows[0].frame,'b');
  assert.ok(!view(p).hidden.includes('b'));
  assert.equal(view(p).next,undefined);
  assert.equal(confirmed(p,'script'),false);
  assert.equal(confirmed(p,'frames'),false);
  assert.deepEqual(p.workspace.runs,before.workspace.runs);
  const undo=structuredClone(p);
  change(undo,{action:'undo'});
  assert.equal(JSON.stringify(undo.shots),original);
  assert.equal(view(undo).trial.status,'pass');
  change(p,{action:'approve',key:'script'});
  assert.equal(view(p).next,undefined);
  produce(p,{op:'resume'});
  assert.equal(view(p).next.index,1);
  assert.equal(view(p).next.reference,'b');
  change(p,{action:'edit',uid:p.shots[1].uid,blocking:{...p.shots[1].blocking,action:'改用另一工具'}});
  assert.equal(sceneView(p).shots[0].image.status,'stale');
  assert.equal(view(p).rows[1].reference,undefined);
});

test('普通生成与独立试帧执行相同的放行条件，纠正要求进入实际提交文本',()=>{
  const p=fixture();
  finish(p,'a');
  assert.deepEqual(view(p).hidden,['a']);
  const s=sceneView(p).shots[0];
  const r={uid:s.uid,key:s.image.key,stage:'image',verdict:'pass',observed:location,
    problems:[],handling:seen,evidence:'锅铲挡住锅沿',
    reality:{context:'inUse',framing:'incidental',background:'natural',surroundings:'厨房灶台',viewpoint:'手机固定'}};
  for(const key of Object.keys(visual)){
    reviewScenes(p,null,[{...r,visual:{...visual,[key]:{status:'fail',evidence:'实物对照存在偏差'}}}]);
    assert.equal(view(p).next.status,'repair');
    assert.deepEqual(view(p).hidden,['a']);
  }
  assert.throws(()=>start(p,'改动全图'),/局部修订/);
  review(p,0,'fail');
  assert.throws(()=>start(p,'调整使用视角'),/局部修订/);
});
