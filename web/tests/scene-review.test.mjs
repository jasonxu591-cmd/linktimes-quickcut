import {changePlan,observedChange} from './handling-fixtures.mjs';
import {visual,grip,seen,motion,reference} from './handling-fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {change,confirmed} from '../scripts/workspace-model.mjs';
import {sceneView,reviewScenes,requireReviewed} from '../scripts/scene-review.mjs';

const kitchen={market:'菲律宾 TK',place:'家中厨房',person:'备餐人右手',product:'透明蓝盖饭盒',
  layout:'案板左侧有水槽',light:'右侧窗光',camera:'手机靠杯子固定',trigger:'上班前装午饭',
  basis:'双手装饭时手机有支撑',avoid:'摄影棚、无缝白底'};
const commute={market:'美国 TK',place:'公交站',person:'通勤者第一视角',product:'黑色挂扣耳机包',
  layout:'背包在左肩',light:'阴天散射光',camera:'左手持手机',trigger:'车来前取耳机',
  basis:'右手可单手取用',avoid:'转台摆拍'};
function setup(locations=[kitchen]) {
  const p={revision:1,workspace:{brief:'TK 带货',route:'creative'},shots:[],
    assets:['a','b','c'].map(id=>({id,kind:'image',role:'可剪素材'}))};
  change(p,{action:'ideas',ideas:[{need:{situation:'上班前备餐',obstacle:'盒盖不易扣紧',mechanism:'两侧卡扣固定',proof:'卡扣齐平',basis:'饭盒结构图'},title:'使用过程',detail:'快速示范',locations}]});
  change(p,{action:'choose',index:0});
  return p;
}
const shot=(start,end,action,location=0,transition='')=>({seconds:2,beat:{effect:changePlan,cutReason:'不同细节单独拍摄'},blocking:{handling:grip,start,end,action,location,transition}});
const shots=[shot('开盖','装满','倒入午饭'),shot('装满','合盖','扣紧两侧')];
function review(p,index,stage='image',extra={},film) {
  const s=sceneView(p,film).shots[index];
  reviewScenes(p,film,[{effect:observedChange,content:'饭盒内食物与锁扣均清晰可见',handling:stage==='film'?{...motion,times:motion.times.map(t=>t+index*2)}:seen,uid:s.uid,stage,key:s[stage].key,reality:{context:'inUse',framing:'incidental',background:'natural',surroundings:'水槽和案板相邻',viewpoint:'手机靠杯固定，双手可用'},visual,verdict:'pass',problems:[],evidence:'水槽仍在左侧，窗光在右',
    observed:p.workspace.ideas[0].locations[s.location],...extra}]);
}

test('普通人使用情境必填，正向棚拍冲突被拦截，禁用词不误伤',()=>{
  assert.throws(()=>setup([]),/场景/);
  assert.throws(()=>setup([{...commute,camera:'摄影棚布光'}]),/冲突/);
  assert.throws(()=>setup([{...commute,camera:'浅景深，产品居中'}]),/冲突/);
  const p=setup([commute]);
  change(p,{action:'draft',shots:[shot('手空','取出耳机','右手打开耳机包')]});
  assert.match(sceneView(p).shots[0].prompt,/公交站/);
  assert.doesNotMatch(sceneView(p).shots[0].prompt,/厨房|转台/);
});
test('不合理的状态跳变与转场在分镜阶段拦截',()=>{
  assert.throws(()=>change(setup(),{action:'draft',shots:[shots[0],shot('空盒','合盖','压盖')]}),/动作断开/);
  const outdoor={...kitchen,place:'公司餐厅',light:'顶灯'};
  const draft=transition=>change(setup([kitchen,outdoor]),{action:'draft',
    shots:[shots[0],shot('合盖','开盖','午休取餐',1,transition)]});
  assert.throws(()=>draft(''),/转场/);
  assert.doesNotThrow(()=>draft('午休时切到公司'));
});
test('先验证代表图，实物偏差自动驳回，修订后旧证据失效，导出要动态审核',()=>{
  const p=setup();
  change(p,{action:'draft',shots});
  change(p,{action:'approve',key:'script'});
  const bind=(i,asset)=>change(p,{action:'sceneFrame',uid:p.shots[i].uid,asset});
  bind(0,'a');
  assert.throws(()=>bind(1,'b'),/代表画面/);
  review(p,0);
  bind(1,'b');
  assert.equal(sceneView(p).shots[1].reference,'a');
  review(p,1,'image',{observed:{...kitchen,mode:'ugc',product:'红盖饭盒'}});
  assert.match(sceneView(p).action,/产品特征/);
  assert.throws(()=>change(p,{action:'approve',key:'frames'}),/镜头 2/);
  bind(1,'c');
  assert.equal(sceneView(p).shots[0].image.status,'pass');
  assert.throws(()=>review(p,1),/复核/);
  review(p,1,'image',{recheck:'换回蓝盖片段'});
  change(p,{action:'approve',key:'frames'});
  const film={duration:4,revision:'v1',clips:p.shots.map((s,i)=>({uid:s.uid,start:i*2,end:i*2+2}))};
  assert.throws(()=>requireReviewed(p,'film',film),/动态|审看/);
  assert.throws(()=>review(p,1,'film',{range:[0,1]},film),/区间/);
  review(p,0,'film',{range:[0,2]},film);
  review(p,1,'film',{range:[2,4]},film);
  requireReviewed(p,'film',film);
  assert.throws(()=>requireReviewed(p,'film',{...film,revision:'v2'}));
  bind(0,'b');
  assert.equal(confirmed(p,'frames'),false);
  review(p,0);
  assert.equal(sceneView(p).shots[1].image.status,'stale');
});

test('动作不合理或不可见时即使请求通过也必须停下，改下一镜需重审衔接',()=>{
  const p=setup();
  change(p,{action:'draft',shots});
  change(p,{action:'approve',key:'script'});
  change(p,{action:'sceneFrame',uid:p.shots[0].uid,asset:'a'});
  const state=()=>sceneView(p).shots[0].image;
  assert.throws(()=>review(p,0,'image',{handling:null}),/实际操作/);
  review(p,0,'image',{handling:{...seen,contact:'unclear'}});
  assert.equal(state().status,'unknown');
  for (const field of ['contact','force','posture','continuity','hands']) {
    review(p,0,'image',{handling:{...seen,[field]:field==='hands'?'left':'fail'}});
    assert.equal(state().status,'fail');
    assert.ok(state().last.fix.includes(grip.contact));
  }
  review(p,0,'image',{recheck:'调整手腕，重新观察握持'});
  p.shots[1].blocking.action='改为旋转';
  assert.equal(state().status,'stale');
});

import {planBeats} from '../scripts/product-story.mjs';
test('新品分镜继承效果证据，动态判断必须单独检查购买收益，拍到动作不能代替解决问题',()=>{
  const p=setup();
  change(p,{action:'draft',shots});
  const w=p.workspace,item=w.ideas[0];
  const demo={operation:'experience',outcome:'observable',target:'卡扣',basis:'从两侧合上',pain:'需要另一只手按住盖',
    benefit:'拿开手后能继续装餐具',destination:'卡扣合上',counterexample:'必须一直压住',support:'documented'};
  item.script={demo,action:'分别扣好两侧',scene:{claim:'process',condition:'午饭装好',baseline:'左手压着盖',
    check:'松手后再看卡扣'}};
  w.director={guided:true,version:2,beats:[],inventory:[],facts:[]};
  planBeats(p,item.need);
  assert.match(p.shots[1].beat.direction.composition,/换手/);
  assert.equal(p.shots[1].beat.proofFocus.benefit,demo.benefit);
  p.shots[0].asset='a';
  p.shots[1].asset='b';
  review(p,0);
  review(p,1);
  const film={duration:4,revision:'v1',clips:p.shots.map((s,i)=>({uid:s.uid,start:i*2,end:i*2+2}))};
  const details={range:[2,4],outcome:'observable',noBackfire:true,outcomeEvidence:'盖子上两处卡扣扣上'};
  const state=()=>sceneView(p,film).shots[1];
  assert.match(state().proofFocus.instructions,/proofRead/);
  assert.throws(()=>review(p,1,'film',details,film),/静音/);
  const proofRead={visible:true,solves:false,observation:'左右卡扣同时合上',nextStep:'另一只手仍按着盖子'};
  review(p,1,'film',{...details,proofRead},film);
  assert.equal(state().film.status,'fail');
  assert.match(state().film.last.cause,/未解决购买问题/);
});

test('局部示意在动态验收中要求接触时机、变化去向和片内标识，单纯对位不能过',()=>{
  const p=setup();
  change(p,{action:'draft',shots:[shots[0]]});
  const w=p.workspace,item=w.ideas[0];
  item.script={
    demo:{operation:'fit',outcome:'engaged',support:'documented',basis:'卡扣朝下对齐边缘',
      benefit:'可定位盖边是否压下',destination:'边缘被压弯',counterexample:'接触前已弯'},
    scene:{claim:'process',baseline:'盖边翘起',condition:'家中厨房',path:{test:'illustration'},
      motion:{operation:'displace',basis:'手按卡扣使边缘向下移动',contact:'卡扣下沿碰到盖边',change:'接触后盖边向下移动',trace:'未按的远侧保持翘起',limit:'只示意接触点变化'}}};
  w.director={guided:true,version:2,beats:[],inventory:[],facts:[]};
  planBeats(p,item.need);
  const shot=p.shots[0];
  assert.equal(shot.beat.localProof.phase,'contact');
  shot.asset='a';
  review(p,0);
  const film={duration:2,revision:'v1',clips:[{uid:shot.uid,start:0,end:2}]};
  const details={range:[0,2],outcome:'engaged',noBackfire:true,outcomeEvidence:'卡扣落在边缘上',
    proofRead:{visible:true,solves:true,observation:'卡扣压低了右边一段',nextStep:'可以辨认压下的位置'}};
  const localRead={observation:'卡扣碰到右角后盖边向下，左侧翘起',causal:true,traced:true,disclosed:true};
  const verdict=mods=>{
    const copy=structuredClone(p);
    review(copy,0,'film',{...details,localRead:{...localRead,...mods}},film);
    return sceneView(copy,film).shots[0].film.last;
  };
  assert.throws(()=>review(structuredClone(p),0,'film',details,film),/实际观察/);
  assert.match(verdict({causal:false}).cause,/先接触/);
  assert.match(verdict({traced:false}).cause,/去向/);
  assert.match(verdict({disclosed:false}).cause,/示意标识/);
  assert.equal(verdict({}).verdict,'pass');
});
