import {changePlan,observedChange} from './handling-fixtures.mjs';
import {grip,reference,visual,seen} from './handling-fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {change} from '../scripts/workspace-model.mjs';
import {inputPolicy,styleStudy} from '../scripts/shot-inputs.mjs';
import {prepareInputs} from '../scripts/shot-submit.mjs';
import {productionView,produce} from '../scripts/shot-production.mjs';

function setup(t) {
  const dir=mkdtempSync(join(tmpdir(),'qc-inputs-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const source=join(dir,'01-原素材');
  mkdirSync(source);
  const assets=['产品外观','使用说明','风格参考','可剪素材'].map(role=>{
    const kind=role==='风格参考'?'video':'image';
    const id=randomUUID()+(kind==='image'?'.png':'.mp4');
    writeFileSync(join(source,id),role);
    return {role,kind,id,duration:10};
  });
  const [product,manual,video,frame]=assets;
  const plan={revision:0,workspace:{brief:'菲律宾 TK 带货'},shots:[],assets};
  const study={transfer:{principle:'展示开盖受力点',technique:'斜拍让手指不遮挡',design:'出门前在厨房接水',exclude:['餐盘']},handling:reference,video:video.id,range:[2,4],setting:'厨房水槽旁',camera:'从左肩上方俯拍',
    light:'窗边自然光',composition:'保留一侧餐盘',adapt:'从使用者视角展示杯盖'};
  const location={market:'菲律宾',person:'右手',place:'厨房',product:'水杯',layout:'水槽在左侧',
    light:'自然光',camera:'手机斜拍',trigger:'出门装水',basis:'参考演示',avoid:'棚拍',study};
  const ideas=s=>change(plan,{action:'ideas',ideas:[{need:{situation:'外出喝水',obstacle:'单手不方便拧盖',mechanism:'翻盖结构',proof:'单手打开杯口',basis:'杯盖说明'},title:'使用场景',detail:'开盖',locations:[{...location,study:s}]}]});
  const init=()=>{
    ideas(study);
    change(plan,{action:'choose',index:0});
    change(plan,{action:'draft',shots:[{seconds:1,beat:{effect:changePlan},blocking:{handling:grip,start:'盖上',end:'打开',action:'翻开盖子'}}]});
    change(plan,{action:'approve',key:'script'});
    const {key,uid}=productionView(plan).next;
    return {key,uid,op:'reserve',prompt:'右手打开盖子'};
  };
  return {dir,source,plan,manual,video,product,frame,study,ideas,init};
}
test('参考视频有时间段和实拍依据，说明图不能充当外观图或视频首帧',t=>{
  const {plan,manual,video,product,frame,study,ideas,init}=setup(t);
  assert.throws(()=>ideas(),/风格参考/);
  assert.throws(()=>styleStudy(plan.assets,{...study,range:[3,12]}),/时长/);
  assert.throws(()=>ideas({...study,video:manual.id}),/风格参考/);
  assert.throws(()=>ideas({...study,handling:undefined}),/参考片中的操作/);
  const req=init();
  assert.match(productionView(plan).next.draft.image,/斜拍让手指不遮挡/);
  for (const id of [manual.id,video.id,frame.id,'/tmp/arbitrary.png']) {
    assert.throws(()=>produce(plan,{...req,refs:[product.id,id]}),/产品外观图/);
  }
  assert.throws(()=>change(plan,{action:'role',asset:manual.id,role:'产品外观'}),/说明图/);
  const row={uid:req.uid,index:0,phase:'video'};
  plan.shots[0].frame=manual.id;
  assert.throws(()=>inputPolicy(plan,row,study),/首帧/);
  plan.shots[0].frame=frame.id;
  assert.deepEqual(inputPolicy(plan,row,study).ids,[frame.id]);
  assert.throws(()=>inputPolicy(plan,row,study,[product.id]),/首帧/);
});
test('实际 CLI 只取得外观图副本，视频观察进入文本，回执与预检绑定且不可重发',t=>{
  const {dir,plan,init,manual,video,product}=setup(t);
  produce(plan,init());
  const {run,uid}=productionView(plan).live;
  const {args,job}=prepareInputs(dir,plan,run,dir);
  assert.equal(args.filter(s=>s==='--ref').length,1);
  assert.equal(readFileSync(args.at(-1),'utf8'),'产品外观');
  assert.match(job.planned,/斜拍让手指不遮挡/);
  assert.doesNotMatch(job.planned,/从左肩上方俯拍|餐盘|厨房水槽旁|窗边自然光/);
  assert.deepEqual(job.inputs.style.handling,reference);
  assert.ok(job.planned.includes(grip.contact) && job.planned.includes(grip.force));
  assert.ok(!job.planned.includes(reference.contact));
  assert.ok(!JSON.stringify(args).includes(manual.id) && !JSON.stringify(args).includes(video.id));
  produce(plan,{op:'dispatch',run,uid});
  assert.throws(()=>prepareInputs(dir,plan,run,dir));
  const receipt={op:'submitted',run,uid,prompt:job.planned,taskId:'fixture'};
  assert.throws(()=>produce(plan,{...receipt,refs:[manual.id]}),/预检/);
  produce(plan,{...receipt,refs:[product.id]});
  assert.equal(productionView(plan).rows[0].sent[0].inputs.style.video,video.id);
});
test('说明图改名副本、预留后改变分类均在调用前被拦截',t=>{
  const {dir,source,plan,product,init}=setup(t);
  produce(plan,init());
  const {run}=productionView(plan).live;
  writeFileSync(join(source,product.id),'使用说明');
  assert.throws(()=>prepareInputs(dir,plan,run,dir),/内容相同/);
  product.role='使用说明';
  assert.throws(()=>prepareInputs(dir,plan,run,dir));
});

import {sceneView,reviewScenes} from '../scripts/scene-review.mjs';
import {checkDesign,transferPlan} from '../scripts/reference-design.mjs';
test('窗轨和厨房都保留工作关系，拦截布景复用，手写提示词不能绕过',t=>{
  const {plan,study,init,ideas}=setup(t);
  assert.throws(()=>ideas({...study,transfer:undefined}),/使用原理/);
  const source={setting:'左侧木窗台，右侧白台面，小盆栽',composition:'窗外椰树和窗边盆栽相映',light:'自然光',camera:'斜俯拍'};
  const transfer=transferPlan(source,{principle:'凹槽跨住凸轨',technique:'顺着轨道保留运动空间',design:'下雨后清洁公寓阳台铝框积尘',exclude:['木窗台','小盆栽','窗外椰树']});
  checkDesign({...source,transfer},'沿轨俯拍，凹槽跨住凸轨');
  assert.throws(()=>checkDesign({...source,transfer},'营造窗 外 椰树和小盆栽'),/沿用/);
  const req=init();
  assert.throws(()=>produce(plan,{...req,prompt:'在水杯旁加餐盘'}),/沿用/);
  assert.equal(productionView(plan).live,undefined);
});
test('逐镜复核区分必要动作、原创布景和照搬，改用新素材才放行',t=>{
  const {plan,study,init,frame}=setup(t);
  init();
  const use=asset=>{const {key,uid}=productionView(plan).next; produce(plan,{op:'use',key,uid,asset})};
  use(frame.id);
  const inspect=originality=>{
    const scene=sceneView(plan),s=scene.shots[0];
    reviewScenes(plan,null,[{uid:s.uid,stage:'image',key:s.image.key,verdict:'pass',visual,handling:seen,observed:scene.locations[0],originality,
      evidence:'开盖区可见',problems:[],recheck:'重新核对道具',reality:{context:'inUse',framing:'incidental',background:'natural',surroundings:'厨房柜门',viewpoint:'手机靠墙'}}]);
  };
  const comparison={video:study.video,range:study.range,setting:{status:'different',evidence:'厨房另一侧接水区'},composition:{status:'functional',evidence:'俯视用于看清杯盖'},props:{status:'copied',evidence:'完整复用餐盘摆放组合'}};
  assert.throws(()=>inspect(),/实际参考片段/);
  assert.throws(()=>inspect({...comparison,range:[0,1]}),/实际参考片段/);
  inspect(comparison);
  assert.equal(productionView(plan).next.status,'repair');
  assert.ok(!productionView(plan).next.retain.includes('scene'));
  assert.throws(()=>inspect({...comparison,props:{status:'different',evidence:'无依据修改结论'}}),/先修订画面/);
  const id=randomUUID()+'.png';
  plan.assets.push({...frame,id});use(id);
  inspect({...comparison,props:{status:'unclear',evidence:'道具被挡'}});
  assert.equal(productionView(plan).next.status,'unknown');
  inspect({...comparison,props:{status:'different',evidence:'通勤包代替餐盘'}});
  assert.equal(productionView(plan).rows[0].status,'pass');
});

test('正式技能生成要求进入适用镜头，不串到其他方案或镜头',t=>{
  const {plan,init}=setup(t);
  const {uid}=init();
  plan.workspace.craft=[
    {skill:'杯具',version:2,uids:[uid],generate:'保留杯盖铰链'},
    {skill:'杯具',version:2,uids:['else'],generate:'其他镜头指令'},
    {skill:'杯具',version:2,idea:'else',generate:'其他方案指令'}
  ];
  const draft=productionView(plan).next.draft;
  assert.match(draft.image,/保留杯盖铰链/);
  assert.match(draft.video,/保留杯盖铰链/);
  assert.doesNotMatch(JSON.stringify(draft),/其他.*指令/);
});
