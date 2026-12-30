import {changePlan,observedChange} from './handling-fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {change,confirmed} from '../scripts/workspace-model.mjs';
import {productionView as view,produce} from '../scripts/shot-production.mjs';
import {sceneView,reviewScenes,requireReviewed} from '../scripts/scene-review.mjs';
import {inputPolicy} from '../scripts/shot-inputs.mjs';
import {grip,visual,seen,motion} from './handling-fixtures.mjs';
const need={situation:'出门前收纳衣物',obstacle:'行李箱盖无法合拢',mechanism:'压缩袋排气',proof:'箱盖能平放',basis:'拉链和气阀实物图'};
const room={market:'美国',person:'旅行者',place:'卧室',product:'压缩袋',layout:'箱子在床边',camera:'固定手机',light:'日光',trigger:'准备出发',avoid:'摆拍',basis:'家庭收纳'};
function create(){
  const p={revision:0,shots:[],workspace:{brief:'TK 带货'},assets:[
    {id:'photo',kind:'image',role:'可剪素材'},{id:'take',kind:'video',role:'实拍',duration:6},
    {id:'brief',kind:'image',role:'使用说明'},{id:'product',kind:'image',role:'产品外观'}]};
  const ideas=n=>change(p,{action:'ideas',ideas:[{title:'出门打包',detail:'收纳',locations:[room],need:n}]});
  assert.throws(()=>ideas({...need,proof:need.mechanism}),/不能重复/);
  ideas(need);change(p,{action:'choose',index:0});return p;
}
const shot=(role,start,end,insight)=>({seconds:2,beat:{effect:changePlan,role,insight,evidence:end},blocking:{start,end,action:insight,handling:grip}});
const pack=()=>[shot('action','袋内有空气','空气排出','按压袋身'),shot('action','空气排出','气阀关闭','锁紧气阀'),shot('result','气阀关闭','箱盖能平放','合上箱盖')];
function draft(p,shots){change(p,{action:'draft',shots});change(p,{action:'approve',key:'script'})}
function review(p,i){
  const s=sceneView(p).shots[i],o=p.shots[i].offset;
  reviewScenes(p,null,[{uid:s.uid,stage:'image',key:s.image.key,verdict:'pass',visual,problems:[],evidence:'床边行李箱',content:p.shots[i].beat.evidence,
    effect:observedChange,handling:p.shots[i].asset?{...motion,times:motion.times.map(t=>o+t)}:seen,observed:sceneView(p).locations[0],
    reality:{context:'inUse',framing:'incidental',background:'natural',surroundings:'床边',viewpoint:'固定手机'}}]);
}
test('三个连续操作只准备一个起始帧，合并时长并分段复核，不用静帧代替成片',()=>{
  const p=create();draft(p,pack());
  const use=asset=>produce(p,{...view(p).next,op:'use',asset});
  assert.equal(view(p).next.requiredSeconds,6);
  assert.match(view(p).next.draft.video,/锁紧气阀.*合上箱盖/);
  use('photo');review(p,0);
  assert.deepEqual(view(p).rows.map(r=>r.status),['pass','joined','joined']);
  assert.throws(()=>requireReviewed(p,'image'));
  change(p,{action:'approve',key:'frames'});
  assert.equal(inputPolicy(p,view(p).next).duration,6);
  p.assets[1].duration=5;
  assert.throws(()=>use('take'),/连续素材/);
  p.assets[1].duration=6;
  use('take');review(p,0);
  assert.throws(()=>produce(p,{...view(p).next,op:'reuse',offset:3}),/紧接/);
  for(const i of [1,2]){
    produce(p,{uid:view(p).next.uid,key:view(p).next.key,op:'reuse'});
    assert.equal(view(p).passed,i);review(p,i);
  }
  assert.equal(confirmed(p,'frames'),true);
  assert.deepEqual(p.shots.map(s=>s.offset),[0,2,4]);requireReviewed(p,'image');
});
test('独立切镜、重复表达与信息缺口分别处理',()=>{
  const shots=pack();shots[1].beat.cutReason='微距核对阀口';
  const p=create();draft(p,shots);
  assert.equal(view(p).rows[0].requiredSeconds,2);
  assert.equal(view(p).rows[1].requiredSeconds,4);
  assert.throws(()=>draft(create(),[shots[0],shots[0]]),/新增信息/);
  shots[0].beat.missing='未核实排气方向';
  assert.throws(()=>draft(create(),shots),/排气方向/);
});
test('非动作卖点选择可剪静帧，不使用产品说明图，成片不重复转视频',()=>{
  const p=create(),s=shot('detail','织纹可见','织纹可见','展示收纳袋面料');
  s.beat.candidates=[{id:'brief'},{id:'photo',evidence:'实物表面纹理'}];draft(p,[s]);
  assert.equal(p.shots[0].asset,'photo');assert.equal(view(p).next.draft.video,undefined);
  review(p,0);change(p,{action:'approve',key:'frames'});assert.equal(view(p).next,undefined);
});
test('足够长的实拍片段优先，短素材不会越界复用',()=>{
  for(const duration of [3,6]){
    const p=create(),shots=pack();p.assets[1].duration=duration;
    shots[0].beat.candidates=[{id:'photo'},{id:'take',range:[0,duration],evidence:'可见按压袋身'}];
    draft(p,shots);assert.equal(p.shots[0].asset,'take');
    assert.equal(p.shots[1].asset,duration===6?'take':'');
  }
});
test('长原片中的短有效区间不向外扩张，不混用其他产品或参考片',()=>{
  const p=create(),shots=pack();
  p.assets.push({id:'style',role:'风格参考',kind:'video',duration:10});
  shots[0].beat.candidates=[{id:'style',range:[0,9],evidence:'参考演示'},{id:'take',range:[1,3],evidence:'压住袋口'}];
  draft(p,shots);
  assert.equal(p.shots[0].asset,'take');
  assert.equal(p.shots[0].offset,1);
  assert.equal(p.shots[1].asset,'');
});

test('不同品类按需求推断问题和结果，不依赖商品名称，拍摄视角改变要分开',()=>{
  const p=create();
  const n={situation:'夜间自行车通勤',obstacle:'车筐里找不到钥匙',mechanism:'按压开关照亮车筐',proof:'钥匙轮廓清楚可见',basis:'用户提供的夜间演示'};
  change(p,{action:'ideas',ideas:[{need:n,title:'夜里取车',detail:'照明',locations:[{...room,product:'夹灯',place:'停车处',layout:'车筐在下方',light:'傍晚',trigger:'寻找钥匙'}]}]});
  change(p,{action:'choose',index:0});
  const shots=[shot(undefined,n.obstacle,n.obstacle,'看不清车筐内部'),shot(undefined,n.obstacle,n.proof,'开灯后找到钥匙')];
  shots[1].lens='俯视车筐';
  draft(p,shots);
  assert.deepEqual(view(p).rows.map(r=>r.beat.role),['pain','result']);
  assert.equal(view(p).rows[1].viewerGoal,n.proof);
  assert.equal(view(p).rows[1].sourceIndex,-1);
});

test('缺失作用依据时拒绝分镜，连续段提示保留各段的作用边界',()=>{
  const shots=pack();
  delete shots[0].beat.effect;
  assert.throws(()=>draft(create(),shots),/动作效果/);
  const p=create(), next=pack();
  next[1].beat.effect={...changePlan,limit:'气阀旁的布料保持原位'};
  draft(p,next);
  assert.match(view(p).next.draft.video,/气阀旁的布料保持原位/);
});
test('普通方法不能无故失效，允许产品强化效果，越界或提前出现均拒绝',async()=>{
  const {auditEffect,planEffect}=await import('../scripts/action-effect.mjs');
  const plan=planEffect({...changePlan,style:'emphasized'});
  assert.equal(auditEffect(plan,undefined).unknown,true);
  assert.deepEqual(auditEffect(plan,{...observedChange,strength:'emphasized'}).issues,[]);
  for(const change of [{outcome:'stable'},{scope:'fail'},{timing:'fail'},{strength:'impossible'},{mechanism:'fail'}])
    assert.ok(auditEffect(plan,{...observedChange,...change}).issues.length);
  const stable=planEffect({...changePlan,expected:'stable',basis:'防滑垫阻止底座位移'});
  assert.deepEqual(auditEffect(stable,{...observedChange,outcome:'stable',after:observedChange.before}).issues,[]);
});
test('单独确认首帧可在暂停时只制作该镜动态，不批准其他镜头',()=>{
  const p=create();draft(p,pack().slice(0,1));
  produce(p,{...view(p).next,op:'use',asset:'photo'});review(p,0);
  produce(p,{op:'pause'});
  const input={...view(p).rows[0],op:'reserve',scope:'singleVideo',prompt:'按压袋子，排出空气'};
  assert.throws(()=>produce(p,input),/已确认首帧/);
  produce(p,{...input,confirmedFrame:'photo'});
  const job=view(p).live;
  assert.equal(job.phase,'video');assert.deepEqual(job.inputs.ids,['photo']);
  assert.equal(view(p).rows[0].phase,'video');
  assert.throws(()=>produce(p,{op:'resume'}));
  produce(p,{...job,op:'dispatch'});
  produce(p,{...job,op:'submitted',refs:['photo'],taskId:'one',prompt:job.planned});
  produce(p,{...job,op:'complete',taskId:'one',asset:'take'});
  assert.ok(view(p).hidden.includes('take'));review(p,0);assert.ok(!view(p).hidden.includes('take'));
  assert.equal(p.shots[0].asset,'take');assert.ok(view(p).paused);assert.ok(!confirmed(p,'frames'));
});

test('替换动作描述后重新推断连续取段，保留合并时长和完整拍摄提示',()=>{
  const p=create();
  draft(p,pack());
  for(const seconds of [3,4]){
    const shots=pack().map((s,i)=>({...s,uid:p.shots[i].uid}));
    shots[1].seconds=seconds;
    shots[1].blocking.action='转动并锁紧气阀';
    draft(p,shots);
    const [root,...tail]=p.shots;
    for(const s of tail){
      assert.equal(s.beat.source,root.uid);
      assert.equal(s.reuseUid,root.uid);
    }
    const first=view(p).rows[0];
    assert.equal(first.requiredSeconds,seconds+4);
    assert.match(first.draft.video,/转动并锁紧气阀.*合上箱盖/);
  }
});
test('修订时换机位重建分段，删除源镜或调整顺序不会保留旧链接',()=>{
  const p=create();
  draft(p,pack());
  const shots=pack().map((s,i)=>({...s,uid:p.shots[i].uid,lens:i?'侧拍':'俯拍'}));
  draft(p,shots);
  assert.equal(p.shots[1].reuseUid,undefined);
  assert.equal(p.shots[2].beat.source,p.shots[1].uid);
  draft(p,shots.slice(1));
  assert.equal(p.shots[1].beat.source,p.shots[0].uid);
  const reordered=[p.shots[1],p.shots[0]].map(s=>({...s,blocking:{...s.blocking,transition:'调整叙事顺序'}}));
  draft(p,reordered);
  assert.ok(p.shots.every(s=>!s.reuseUid&&!s.beat.source));
});
test('显式指定原来的源镜时按普通复用处理，后续改文案仍尊重选择',()=>{
  const p=create();
  draft(p,pack());
  const shots=structuredClone(p.shots);
  shots[2].reuseFrom=0;
  draft(p,shots);
  draft(p,p.shots.map(s=>({uid:s.uid,seconds:s.seconds,text:'新字幕'})));
  assert.equal(p.shots[2].reuseUid,p.shots[0].uid);
  assert.equal(p.shots[2].beat.source,undefined);
  assert.equal(p.shots[1].beat.source,p.shots[0].uid);
});
test('连续动作只在结果镜核对最终去向，未到结果不会要求提前变化',()=>{
  const p=create();
  p.workspace.productScript={demo:{target:'压缩袋',destination:'箱盖完整闭合',counterexample:'用手强压箱盖'}};
  change(p,{action:'draft',shots:pack()});
  assert.deepEqual(p.shots.map(s=>!!s.beat.demoProof),[false,false,true]);
});

test('动作证明优先匹配可见且连续的已审范围，要求实测时拒绝生成结果',()=>{
  const p=create(),shots=pack();
  p.assets.push({id:'clear',role:'可剪素材',kind:'video',duration:7});
  shots[0].beat.candidates=[{id:'take',range:[0,6],evidence:'画面挡住阀门',visible:false},
    {id:'clear',range:[1,7],evidence:'清楚露出排气阀',visible:true,continuous:true,fit:true}];
  draft(p,shots);
  assert.equal(p.shots[0].asset,'clear');
  assert.equal(p.shots[0].beat.selection.eligible,1);
  const other=create();
  other.assets[1].generated=true;
  const real=pack();
  Object.assign(real[0].beat,{requiresReal:true,candidates:[{id:'take',range:[0,6],evidence:'只有生成结果'}]});
  assert.throws(()=>draft(other,real),/实拍/);
});
