// Classify by the actual reason to watch and buy, not an author's format tag.
export const paths={
  comparison:'替代对比',story:'生活共鸣',satisfaction:'感官满足',mechanism:'结构发现',
  effect:'结果冲击',trust:'疑虑验证',routine:'实用技巧'
};
export const tests={fact:'资料核验',illustration:'标准操作示意',physical:'实际使用条件',comparison:'公平对照',effect:'真实功效'};
export const effectGuide='先按画面、台词及收尾中最强的实际承诺核对。资料支持的操作所致局部位移、形变、接触痕迹可作标明边界的示意，审接触前后、未作用区、去向与人工接手前的独立收益。仅有接触不能承诺清除或适配。具体间隙、持续表现、完整收集、去污、与替代方法比较须有对应证据。普通场景或另一只手入画本身不构成实测要求。拒绝时点明超界原句或画面及反例。';
export const changeGuide=effectGuide+'每个批次先从不同购买动机反推产品作用、可见变化和用户收益，写多个候选相互竞争。相同作用只换道具、机位或污染物算同一方案。先发散生活困境、期待兑现、感官满足、社交故事、拒买疑虑，各写触发事件、静音可见的变化和购买理由。握持、规格、步骤只作辅助。可用近景、对比色和节奏突出变化，不夸大能力。资料明确的普通操作可用 scene.claim=process，scene.motion={contact,change,trace,limit} 四段各至少六字，分别写动作起点、局部可见变化、去向及未作用区域、效果边界。仅限 experience、displace 或有依据的机械 transform。对位后另有局部变化时，保留 fit 主作用，motion 另填 operation 和 basis，引用另一条本品操作事实原文。独审认可才用 illustration。必须明示操作示意，不能当功效实测。';
export const pathGuide=changeGuide+'按观众被说服的核心原因填 path={kind,reason,claim,test,reject}。kind 取 '+JSON.stringify(paths)+
  '。依赖其他办法受阻、优劣或省步骤的全部归 comparison，不能换故事包装。reason 写目标受众从观看到想拥有的具体原因；claim 写一个可证伪的最小承诺；reject 写会推翻承诺的可观察反例。test 取 fact 仅本品资料直接支持的外观，illustration 仅资料明确的操作、辨认步骤或上述局部变化，可示意但不得承诺结果、适配或持续表现，physical 依赖真实空间、特定行为或尺寸，comparison 依赖另一方法的表现，effect 依赖效果。只展示出厂已有的结构，不依赖对手失败、实测或优劣时按结构事实判断。限制语不是正面卖点。实际比较与效果不能降为示意。';
const invalid=msg=>{throw Object.assign(Error(msg),{status:400})};
const detail=v=>typeof v==='string'&&v.trim().length>=6&&v.length<=400;
// Only remove explicit editorial exclusions. Negative performance promises
// ("不漏水", "不会打滑") remain claims. Never suppress the structured test.
function asserted(fields){
  return fields.filter(Boolean).flatMap(v=>String(v).split(/[，。！？；,;!?\n]|(?:但是|不过|然而|仍然|但|却|同时|而且|\bbut\b)/iu))
    .map(v=>v.trim()).filter(v=>!/^(?:不(?:展示|显示|呈现|出现|宣称|承诺|声称|演示)|禁止(?:展示|宣称|演示)|避免(?:展示|暗示|宣称)|(?:do not|don't|never) (?:show|claim|promise)\b)/iu.test(v)||
      /(?:保证|实测|实际能|依然|只需|就能|可以|能够|确实|直接证明|guarantee|will |can )/i.test(v)).join(' ');
}
// A second documented action never changes the primary use or its evidence.
export function motionFact(script,director){
  const m=script?.scene?.motion;
  if(!m?.basis||m.basis===script.demo?.basis)return;
  return director?.facts?.find(f=>f.kind==='operation'&&f.text===m.basis&&f.asset&&
    !f.generated&&!f.pendingRun&&['使用说明','实拍'].includes(f.role));
}
export function localMotion(script){
  const {scene:s,demo:d}=script;
  if(!s?.motion||s.claim!=='process'||d?.support!=='documented'||s.hazards?.includes('clearance'))return false;
  const parts=['contact','change','trace','limit'].map(k=>s.motion[k]);
  if(!parts.every(detail)||new Set(parts.map(x=>x.trim())).size!==4)return false;
  const extra=s.motion.operation;
  if(extra&&(!['fit','experience'].includes(d.operation)||!s.motion.basis||s.motion.basis===d.basis))return false;
  const op=extra||d.operation;
  if(!['experience','displace'].includes(op)&&
    !(op==='transform'&&/折叠|展开|旋转|翻转|推拉|滑动|伸缩|开合|卷起|fold|rotate|slide|unroll|extend|retract/i.test(s.motion.basis||d.basis)))return false;
  const claims=asserted([...parts,s.check,s.pitch?.hook,s.pitch?.turn,s.pitch?.payoff,
    script.line,script.action,script.after,script.cta,script.opening,d.benefit,d.destination]);
  return !strongClaim.test(claims);
}
const strongClaim=/恢复(?:原有)?光泽|全部收集|全部聚拢|吸附住|一滴不剩|始终受压|持续受压|实测|清洁如新|百分百|零残留|永久|持久|见效|治愈|消毒|抑菌|防水|强力去|省水|省电|省力|立刻干净|[0-9]+(?:倍|次|天|小时|分钟)|[0-9]\s*％|proven|all stains|100 percent|siguradong|保证|彻底|完全清|焕然一新|去除|带走|吸走|清除|无残留|擦净|去污|去油|油污|油膜(?:消失|脱落|转移)|杀菌|除菌|治疗|防护|百分之|[0-9]%|一遍就|一擦就|tested|guarantee|remov|spotless|disinfect|tanggal lahat|walang tira/i;
export function pathOf(raw,script){
  if(!raw||!Object.hasOwn(paths,raw.kind)||!Object.hasOwn(tests,raw.test)||
    ![raw.reason,raw.claim,raw.reject].every(detail)||new Set([raw.reason,raw.claim,raw.reject].map(x=>x.trim())).size!==3)
    invalid('请独立标明购买路径、购买理由、最小承诺、验证方式和否决条件');
  const {scene={},demo}=script;
  const text=asserted([demo.pain,demo.benefit,scene.check,scene.pitch?.turn,script.line])+' '+raw.claim;
  // Same-subject before/after is a narrative format, not a competing method.
  const split=script.format==='comparison'||scene.pitch?.form==='comparison';
  const localPair=raw.test==='illustration'&&localMotion(script)&&
    !/竞品|另一款|普通工具|对照组|传统方法|替代品|普通.{1,8}(?:受阻|碰到|失败|卡住)|对比其他|相比之下|unlike |kumpara|相比|优于|胜过|不如|比起|versus|\bvs\b|kaysa|better than|faster than/i.test(
      [text,script.opening,script.action,script.after,script.cta,scene.pitch?.hook,scene.pitch?.payoff].join(' '));
  const comparison=raw.kind==='comparison'||raw.test==='comparison'||scene.motive==='comparison'||(split&&!localPair)||
    /比.{1,15}(?:更快|更省|更干净)|两种工具|两件工具|普通.{1,8}(?:受阻|碰到|失败|卡住)|[\s]versus[\s]|compared to|faster than|mas mabilis kaysa/i.test(text);
  const effect=scene.claim==='performance'||demo.support==='observed'||!['fit','display','experience'].includes(demo.operation);
  const promise=raw.claim+' '+asserted([...(scene.motion?[scene.motion.contact,scene.motion.change,scene.motion.trace,scene.motion.limit,scene.pitch?.payoff,scene.check,script.cta]:[]),script.line,script.opening,script.action,script.reason,demo.benefit,script.after,demo.destination]);
  // Crossing a visual reference alone says nothing about physical clearance.
  const geometry=promise.replace(/(?:从|沿|经过)?(?:画面中)?(?:圆心|标记线|刻度线|参考线|中心线|中线)穿过(?=一半|就|后|时|再|停|[，。\s]|$)|穿过(?:画面中)?(?:圆心|标记线|刻度线|参考线|中心线|中线)(?!下方|下的|之间|处的)/gu,'');
  const physical=scene.hazards?.includes('clearance')||
    /(?:不会|不再|无法|难以|刚好|恰好|能否|是否|能不能|会不会|不|没能)碰到|碰到.{0,8}(?:障碍|卡住|挡住|受阻)|撞到|滑脱|穿过|间隙|次数|耗时|能放下|卡顿|阻挡|脱轨|跳轨|不偏|不卡|不断开|全程保持|始终对准|不中断|不偏移|不会卡|持续对正|滑行稳定|不掉落|不跑偏|不沾手|不卡顿|连续拉过|不(?:会)?打滑|won.t slip|stays aligned|hindi natatanggal|一拉到底|精准贴合|适配所有|承重|不漏|防水|省时|节省|更快|\d+\s*(?:秒|厘米|毫米|cm|mm|kg)|clearance|slips? off|fits all|never slips|leakproof/i.test(geometry);
  const standard=demo.support==='documented'&&['structure','process'].includes(scene.claim)&&
    ['display','experience','fit'].includes(demo.operation);
  const guide=standard&&['fact','illustration'].includes(raw.test)&&!physical;
  const resultClaim=/去除|吸走|带走污|除菌|不留痕|擦净|防渗|去污|removes? (?:all|dirt|stains)/i.test(promise);
  // A directly visible movement is not a test of material identity or cause.
  const diagnosis=/由此(?:证明|判定)|这就说明|证实是|说明它是|diagnosed as|proves? (?:that|it)|patunay na|(?:ito|iyan|yan)[, ]+(?:tuklap|kalawang|amag|sira|bitak|tagas)\b/i.test(promise);
  const illustrated=!diagnosis&&raw.test==='illustration'&&localMotion(script)&&!physical&&!resultClaim&&!strongClaim.test(promise);
  const fitCheck=raw.test==='physical'&&scene.motion&&!diagnosis&&!resultClaim&&!strongClaim.test(promise)&&scene.claim!=='performance';
  const test=comparison?'comparison':illustrated?'illustration':fitCheck?'physical':(diagnosis||scene.motion||effect||resultClaim||raw.test==='effect')?'effect':
    guide?(demo.operation==='display'&&raw.test==='fact'?'fact':'illustration'):'physical';
  return {kind:comparison?'comparison':raw.kind,reason:raw.reason,claim:raw.claim,test,reject:raw.reject};
}
// Both blind passes use the same evidence ceiling, never the other reader's grades.
export function scopeConflict(impact,path,script){
  if(script?.scene?.motion&&path?.test==='illustration'&&impact?.scope&&impact.scope!=='local')
    return '承诺与证据冲突，有明确局部变化的示意不能仅按结构或姿势核验';
  if(impact?.scope==='local'&&script&&!localMotion(script))
    return '承诺与证据冲突，局部变化缺有效动作依据、接触、变化或去向，请单独修订复评';
  if(impact?.inference&&!['measured','comparison'].includes(impact.scope))
    return '可见变化不能证明成因，需删除推断或提供独立依据';
  const allowed={measured:['effect','physical'],local:['illustration'],gesture:['illustration','fact'],feature:['illustration','fact'],comparison:['comparison']};
  if(impact?.scope&&!allowed[impact.scope]?.includes(path?.test))
    return '承诺与证据范围不一致，需核对动作、对照及实际效果';
}
export function checkIdeaProof(item){
  const script=item.script,path=script?.scene?.path;
  const scope=item.assessment?.insight?.watch?.scope;
  if(scope==='local'&&!path)return ['局部变化缺少独立评估的证明方式'];
  if(!path||!scope)return [];
  const actual=pathOf(path,script);
  const conflict=scopeConflict(item.assessment.insight.watch,actual,script);
  if(conflict)return [conflict];
  return actual.test===path.test&&actual.kind===path.kind?[]:['承诺或证明条件变化，需要重新评估'];
}
export function classify(item,raw){
  const path=pathOf(raw,item.script);
  const script={...item.script,scene:{...item.script.scene,path}};
  const a={...item.assessment,path};
  if(path.test==='illustration'){
    a.method='依据本品资料示意，禁止暗示实测';
    a.status=script.scene.motion?'局部变化示意，待核对接触及残余':'仅展示标准操作';
  }
  if(requiresEvidence(path)){
    const s=script.scene,d=script.demo;
    a.real=true;a.blocked=true;
    a.status='待核验 · '+tests[path.test];
    a.method='先核对同条件原片';
    a.risk={level:'实拍',points:null,factors:[tests[path.test]],mitigation:path.reject};
    a.request={target:d.target,condition:s.condition,place:item.locations?.[0]?.place,baseline:s.baseline,
      action:d.basis,check:path.claim+'。'+s.check,avoid:path.reject,fallback:s.fallback};
  }
  return {...item,assessment:a,script};
}
export const requiresEvidence=path=>!!path&&!['fact','illustration'].includes(path.test);
export const pathKind=x=>x.assessment?.path?.kind;
export function mixLimit(size){
  return size<=2?1:Math.ceil(size/3);
}
export function crowded(prior,row,size){
  const mode=x=>x.assessment?.insight?.watch?.mode;
  if(mode(row)&&size>=3){
    const supporting=x=>['story','objection'].includes(mode(x));
    if(supporting(row)&&prior.filter(supporting).length>=Math.ceil(size/2))return true;
    if(mode(row)==='objection'&&prior.some(x=>mode(x)==='objection'))return true;
  }
  const kind=pathKind(row);
  return !!kind&&prior.filter(x=>pathKind(x)===kind).length>=mixLimit(size);
}
export const proofGuide=changeGuide+'有 motion.basis 时创意和分镜评审另交 motionAsset，引用该操作事实对应素材，必须独立核对两种作用。另有 motion 时 validation 另填 causal=true 和 disclosed=true，逐镜核对接触后才变化、去向连续、未作用区保留、片内标明示意。scene.path 要独立核查，若实际依赖对照、物理条件或功效却只标 fact，退回。独立分镜审核在 editorialReview 顶层回传全新 contextId。分镜提交行另填 validation={verdict:pass/fail/unknown,observed,disproof}，分别写真实观察和排除反例的证据。fact 用当前本品资料；illustration 仅展示有依据的步骤，validation 增加 illustrativeOnly=true，核对无实测承诺。其他类型再填 before/after={asset,time}，定位实拍基准与结果，时间用源片秒。对照须有独立基准 pain 段，且 normalUse、sameConditions 均为 true；功效须同源连续并填写 outcomeTracked=true 核对去向，对比涉及功效时另填 productBefore={asset,time} 指向本品操作开始。未见原片不得通过。';
export function validateProof(item,row,assets,runs,director){
  const path=item.script?.scene?.path;
  if(!path||!item.shots)return [];
  const checked=pathOf(path,item.script);
  if(checked.test!==path.test||checked.kind!==path.kind)return ['承诺或证明条件变化，需要重新评估'];
  const v=row.validation;
  if(v?.verdict==='fail')return ['实证反驳卖点，停止该承诺并更换方向'];
  if(v?.verdict!=='pass'||!detail(v.observed)||!detail(v.disproof)||
    new Set([v.observed,v.disproof,path.claim,path.reject].map(s=>s.trim())).size!==4)
    return ['缺独立的卖点实证与反例核对'];
  if(item.script.scene.motion?.basis&&(!row.motionAsset||motionFact(item.script,director)?.asset!==row.motionAsset))
    return ['附加动作须核对本品对应操作依据'];
  if(!requiresEvidence(path)){
    if(item.script.scene.motion&&(v.causal!==true||v.disclosed!==true||!localMotion(item.script)))
      return ['示意需核对动作因果、变化范围和片内标识'];
    if(path.test==='illustration'&&(v.illustrativeOnly!==true||!director?.facts?.some(f=>
      f.asset===row.evidenceAsset&&f.text===item.script.demo.basis&&
      (f.kind==='operation'||(item.script.demo.operation==='display'&&f.kind==='structure')))))
      return ['操作示意须匹配本品操作依据且不能暗示实测效果'];
    if(!director?.facts?.some(f=>f.asset===row.evidenceAsset&&f.text===item.script.demo.basis))
      return ['结构和操作须由本品资料直接支持'];
    return [];
  }
  const {scene,demo}=item.script;
  function located(point,roles){
    const asset=assets.find(a=>a.id===point?.asset);
    if(!asset||asset.kind!=='video'||asset.role!=='实拍'||asset.generated||asset.pendingRun||asset.instructionsOnly||
      runs?.some(r=>r.asset===asset.id)||!Number.isFinite(asset.duration)||!Number.isFinite(point.time)||point.time<0||point.time>=asset.duration)return false;
    return item.shots.some(shot=>{
      const offset=shot.offset??0,role=shot.beat?.role;
      return shot.asset===asset.id&&roles.includes(role)&&offset<=point.time&&point.time<offset+shot.seconds&&
        director?.inventory.some(c=>c.id===asset.id&&c.role===role&&c.real&&c.fit&&c.visible&&c.continuous&&
          c.condition===scene.condition&&c.target===demo.target&&c.location===item.locations?.[shot.blocking?.location??0]?.place&&
          c.range?.[0]<=offset&&c.range[1]+.001>=offset+shot.seconds);
    });
  }
  const pair=path.test==='comparison';
  if(!located(v.before,pair?['pain']:['pain','action','result'])||!located(v.after,['result'])||
    (v.before.asset===v.after.asset&&v.before.time>=v.after.time))
    return ['卖点基准与结果须分别定位到同条件原片的有效取段'];
  if(pair&&v.before.asset===v.after.asset&&item.shots.some(s=>s.beat?.role==='pain'&&s.asset===v.before.asset&&
      item.shots.some(t=>['action','result'].includes(t.beat?.role)&&t.asset===s.asset&&
        (s.offset??0)<(t.offset??0)+t.seconds&&(t.offset??0)<(s.offset??0)+s.seconds)))return ['对照与本品不能复用同一段动作'];
  if(pair&&(v.normalUse!==true||v.sameConditions!==true))return ['对照工具必须正常使用并保持同等条件'];
  if(path.test==='effect'||scene.claim==='performance'||demo.support==='observed'||!['fit','display','experience'].includes(demo.operation)){
    const start=pair?v.productBefore:v.before;
    if(!located(start,['pain','action'])||start.asset!==v.after.asset||start.time>=v.after.time||
       (pair&&!located(start,['action'])))return ['功效需同源定位本品动作前后的真实变化'];
    const placeAt=(p,roles)=>item.locations?.[item.shots.find(s=>s.asset===p.asset&&roles.includes(s.beat?.role)&&
      (s.offset??0)<=p.time&&p.time<(s.offset??0)+s.seconds)?.blocking?.location??0]?.place;
    const afterPlace=placeAt(v.after,['result']);
    if(!afterPlace||placeAt(start,['action','pain'])!==afterPlace||v.outcomeTracked!==true||!director.inventory.some(c=>c.real&&c.continuous&&c.fit&&c.visible&&c.target===demo.target&&
      c.condition===scene.condition&&c.location===afterPlace&&c.id===v.after.asset&&c.range?.[0]<=start.time&&c.range[1]>v.after.time))return ['功效需连续实拍并核对实际变化去向'];
  }
  return [];
}
