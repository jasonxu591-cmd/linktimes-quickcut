// A proposed shot is a hypothesis. Only the existing asset and shot reviews certify a result.
import {motionFact,pathOf,requiresEvidence} from './creative-path.mjs';
import {productionRisk} from './campaign-plan.mjs';

const designs={
  display:{
    contrast:'从整件找到影响选购的细节，再回到实际使用位置',
    amplify:'保留整体比例，在同一画面局部放大识别点',
    alternative:'裁切隐藏了尺寸或朝向，观众可能认错部件'
  },
  fit:{
    contrast:'起初分离、接触点对位、接合后能继续的动作',
    amplify:'沿接合面低角度拍，露出两侧边缘和限制空间',
    alternative:'视差造成假贴合，或者靠另一只手托住'
  },
  transfer:{
    contrast:'同框追踪原处、接触面和最终承接处',
    amplify:'固定曝光，用衬底反差保留两端细节，移开产品后再检查',
    alternative:'仅被遮住、推散或挤到画外，未转移到承接面'
  },
  collect:{
    contrast:'从分散状态追到入口，停止操作后检查留存与回落',
    amplify:'斜拍入口和承接区，保留漏掉的部分',
    alternative:'手工归拢或道具接住，产品只引起了局部移动'
  },
  displace:{
    contrast:'在固定参照旁交代起点、接触后移动方向与停下的位置',
    amplify:'贴近移动前沿，用未触及区衬托变化，停留看剩余物',
    alternative:'物体只藏在产品下方，或靠倾斜和外力自行移动'
  },
  transform:{
    contrast:'对照相同参照物，交代变化起点、过渡和结束后的状态',
    amplify:'固定构图保留完整轮廓，变化幅度最大处短暂停留',
    alternative:'换了样品、角度或光线，或只有受力时短暂变形'
  },
  protect:{
    contrast:'记录暴露前状态、实际暴露范围及同条件下的末态',
    amplify:'让防护边界和暴露区同时可见，保留未受保护的参照',
    alternative:'未真正暴露或对照条件更差，无法归因于产品'
  },
  experience:{
    contrast:'从受限的日常动作切入，展示操作者怎样继续原任务',
    amplify:'让手、受限位置和作用部位同框，保留停顿和换手',
    alternative:'靠辅助者完成，或将一种姿势解读成长期省力'
  }
};
export function effectOptions(operation,secondary){
  if(!Object.hasOwn(designs,operation))return;
  const result={...designs[operation]};
  if(secondary!==operation&&Object.hasOwn(designs,secondary)){
    for(const key of Object.keys(result))result[key]+='。'+designs[secondary][key];
  }
  return result;
}

const boundaries={
  hypothesis:'先核对适用条件和反例，只记录待验证用途，不能展示为已证实结果',
  fact:'只辨认本品原始资料可见的结构，不能据此承诺使用效果',
  illustration:'标明操作示意，只表现已知操作及其可见局部变化，不宣称实测、适配或持续表现',
  physical:'仅在相同实物和空间条件下验证，不能由示意画面推断尺寸或持续表现',
  comparison:'双方正常使用并保留同条件基准，不能制造替代方法失效',
  effect:'需要连续本品实拍，核对动作前后、实际去向与反例，不用生成结果作证'
};

// Re-evaluate even when a previous version already has a test tag. Before blind
// classification, use a neutral provisional path, never an inferred endorsement.
function scope(script){
  const {scene,demo,trial}=script;
  if(!['documented','observed'].includes(demo.support)&&
     !(['verified','limited'].includes(trial?.state)&&trial.decision?.asset))return 'hypothesis';
  if(!['structure','process','performance'].includes(scene.claim)||
     ![scene.condition,scene.baseline,scene.check,demo.target,demo.basis].every(v=>typeof v==='string'&&v.trim())||
     scene.hazards!=null&&!Array.isArray(scene.hazards))return 'hypothesis';
  if(scene.motion!=null&&!['contact','change','trace','limit'].every(k=>
     typeof scene.motion[k]==='string'&&scene.motion[k].trim()))return 'hypothesis';
  // Blind copies intentionally omit reason. A partial legacy path, however,
  // must not be silently replaced with a less restrictive proof type.
  const path=scene.path==null?{
    kind:'mechanism',test:demo.operation==='display'?'fact':'illustration',
    claim:'待核对脚本中的最强承诺',reason:'内部识别证据范围',reject:'独立检查使用条件'
  }:{...scene.path,reason:scene.path.reason??'内部识别证据范围'};
  try{return pathOf(path,script).test}
  catch(error){
    if(error.status===400)return 'hypothesis';
    throw error;
  }
}

const validRange=r=>Array.isArray(r)&&r.length===2&&r.every(Number.isFinite)&&r[0]>=0&&r[0]<r[1];
function sources(item,director,evidence){
  if(evidence==='hypothesis')return {clips:[],missing:[]};
  const {demo,scene}=item.script,place=item.locations?.[0]?.place;
  const real=requiresEvidence({test:evidence});
  const roles=real?(evidence==='comparison'?['pain','action','result']:['action','result']):
    demo.operation==='display'?['detail']:['action'];
  const inventory=Array.isArray(director?.inventory)?director.inventory:[];
  const matching=inventory.filter(c=>c?.id&&c.target===demo.target&&place&&c.location===place&&
    c.fit===true&&c.visible===true&&
    (real?c.real===true&&c.condition===scene.condition&&!c.generated&&!c.pendingRun&&!c.instructionsOnly:
      !c.condition||c.condition===scene.condition)&&
    (c.role==='detail'&&!c.range||c.continuous===true&&validRange(c.range)));
  const clips=matching.filter(c=>roles.includes(c.role))
    .map(({role,id,range})=>({role,id,range:range?.slice()}));
  const missing=roles.filter(role=>!clips.some(c=>c.role===role));
  // A result from a different take cannot prove a change. A comparison baseline
  // can be separate, but must not double as the product demonstration.
  const needsTrace=evidence==='effect'||scene.claim==='performance'||demo.support==='observed'||
    !['fit','display','experience'].includes(demo.operation);
  if(real&&!missing.length){
    const pairs=clips.filter(c=>c.role==='action').some(a=>clips.some(b=>{
      if(b.role!=='result')return false;
      if(a.id===b.id&&a.range[0]>=b.range[1])return false;
      if(needsTrace&&(a.id!==b.id||!matching.some(span=>span.id===a.id&&span.range&&
        span.range[0]<=a.range[1]&&span.range[1]>=b.range[0])))return false;
      return evidence!=='comparison'||clips.some(p=>p.role==='pain'&&[a,b].every(x=>
        x.id!==p.id||x.range[1]<=p.range[0]||p.range[1]<=x.range[0]));
    }));
    if(!pairs)missing.push('continuity');
  }
  return {clips,missing};
}

export function effectReview(item){
  const script=item?.script;
  const scene=script?.scene,d=script?.demo,design=effectOptions(d?.operation,scene?.motion?.operation);
  if(!scene||!design)return;
  const motion=scene.motion;
  const beats={before:scene.baseline,action:motion?.contact||script.action||scene.pitch?.turn||d.basis,
    after:motion?.change||script.after||scene.pitch?.payoff||d.destination,
    trace:motion?.trace||scene.check,benefit:d.benefit};
  const checks=[design.contrast,scene.check,d.operation==='display'?
    '静音看细节能否解决具体的选购疑问':'静音检查产品独立作用后，用户能否继续原来的事'];
  if(motion)checks.push('检查接触前没有提前变化，未作用区和辅助收尾都能辨认');
  return {operation:d.operation,beats,amplify:design.amplify,
    alternatives:[...new Set([d.counterexample,design.alternative].filter(Boolean))],
    boundary:boundaries[scope(script)],checks};
}

export function effectDesign(item,director={}){
  const review=effectReview(item);
  if(!review)return;
  const {script}=item,{demo:d,scene}=script;
  const evidence=scope(script);
  const facts=Array.isArray(director?.facts)?director.facts:[];
  const basis=facts.find(f=>f?.asset&&f.text===d.basis&&!f.generated&&!f.pendingRun&&
    (!f.role||['使用说明','产品外观','实拍'].includes(f.role))&&
    (d.support==='observed'?f.kind==='result'&&f.role==='实拍'&&validRange(f.range):
      scene.motion?f.kind==='operation':f.kind==='operation'||d.operation==='display'&&f.kind==='structure'||
      f.kind==='result'&&f.role==='实拍'&&validRange(f.range)));
  const gaps=[];
  const {clips,missing}=sources(item,director,evidence);
  const real=evidence!=='hypothesis'&&requiresEvidence({test:evidence});
  const risk=evidence==='hypothesis'?{level:'待验证',points:null,factors:[review.boundary],mitigation:scene.check}:
    real?{level:'实拍',points:null,factors:[review.boundary],mitigation:scene.check}:
      productionRisk({...script,action:script.action||review.beats.action},null,director?.experience);
  if(evidence==='hypothesis')gaps.push('先核对用途与已有产品资料，记录试验结论');
  if(!basis)gaps.push('缺少与当前演示对应的本品依据');
  if(scene.motion?.basis){
    const fact=motionFact(script,director);
    if(fact)review.motionBasis=structuredClone(fact);
    else gaps.push('缺附加动作对应的本品操作依据');
  }
  if(item.assessment?.insight?.watch?.scope==='local'&&!scene.motion)
    gaps.push('局部变化缺少动作设计，待单稿复评');
  if(review.beats.before===review.beats.after&&d.operation!=='protect'&&d.operation!=='display')
    gaps.push('同一基准下看不到作用前后的区别');
  if(review.beats.after===d.counterexample)gaps.push('效果与反例无法区分');
  // Attribute the benefit before any helper completes the task. Do not expose
  // this reader's assessment, scores, or notes to the next blind review.
  const watch=item.assessment?.insight?.watch;
  if(watch?.owner==='external')gaps.push('收尾替产品完成了核心作用，需重构产品独立起效的一步');
  if(watch?.owner==='assisted'){
    review.beats.beforeFinish=watch.benefitFrame;
    review.beats.finish=watch.finish;
    review.checks.push('在辅助动作前留出可辨认的独立结果，分清产品贡献与人工收尾');
  }
  let method='verify';
  if(!gaps.length){
    if(real&&missing.length){
      const label={pain:'公平对照基准',action:'本品操作',result:'作用结果',continuity:'同源顺序及独立对照片段'};
      gaps.push(...missing.map(k=>'待核对同条件实拍 · '+label[k]));
      method='request';
    }else if(clips.length)method='reuse';
    else if(evidence==='fact')method='still';
    else method=risk.level==='高'?'split':'motion';
  }
  const checks=review.checks;
  if(method==='reuse')checks.push('库存仅作候选，按镜头职责核对原片区间和实际变化');
  if(method==='split')checks.push('可分开前奏和收尾，接触至结果保持连续，避免切镜代替变化');
  return {...review,evidence,basis:basis&&structuredClone(basis),risk,method,clips,gaps};
}
