import {productionRisk,hazardKeys} from './campaign-plan.mjs';
import {needsProof} from './director-checks.mjs';
import {shotGuide,selectRoute} from './director.mjs';
import { selectedScript } from './product-script.mjs';
import { sellingProfile, directBeat, paceDraft } from './selling-edit.mjs';
import {effectReview} from './effect-design.mjs';
import { planEffect } from './action-effect.mjs';
// The agent reads the product and media. The planner turns those observations
// into editorial constraints without a product-name dictionary.
function requirePlan(ok,message) {
  if (!ok) throw Object.assign(Error(message),{status:400});
}
const normalize=v=>v.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');
function text(value,label) {
  requirePlan(typeof value==='string' && value.length<=300 && normalize(value).length>=2,'请写明'+label);
  return value.trim();
}
export function needProfile(input) {
  const result={};
  for(const [key,label] of Object.entries({situation:'什么人在什么情境下使用',obstacle:'具体困难或未满足的需求',mechanism:'产品如何解决需求',proof:'观众能直接看见的验证结果',basis:'依据哪份素材或需求判断'}))
    result[key]=text(input?.[key],label);
  requirePlan(new Set([result.obstacle,result.mechanism,result.proof].map(normalize)).size===3,'需求、解决方式和可见结果不能重复');
  if(input.presentation)result.presentation=sellingProfile(input.presentation);
  return result;
}
export const selectedNeed=w=>w.ideas?.[w.selected]?.need||w.need;
const roles={pain:'建立需求',detail:'解释结构',action:'演示使用',result:'验证效果',cta:'购买引导'};
export function planBeats(plan,need) {
  if(!need) return;
  const {shots,assets}=plan;
  if(need.presentation)paceDraft(shots,plan);
  const script=selectedScript(plan.workspace);
  const local=script?.scene?.path?.test==='illustration'&&script.scene.motion;
  const design=(plan.workspace.director?.guided||local)&&effectReview({script});
  const seen=new Set();
  for(const [i,s] of shots.entries()) {
    const b=s.blocking,raw={...s.beat};
    requirePlan(b,'产品镜头缺少动作设计');
    const moving=b.start!==b.end || b.handling.change || b.handling.hands!==b.handling.endHands;
    const point=normalize(text(raw.evidence||b.end,'可观察的结果'));
    const role=raw.role || (point===normalize(need.obstacle)?'pain':point===normalize(need.proof)?'result':moving?'action':'detail');
    requirePlan(Object.hasOwn(roles,role),'请核对镜头目的');
    if(needsProof(selectedScript(plan.workspace))&&(['action','result'].includes(role)||(role==='pain'&&selectedScript(plan.workspace).scene.path?.test==='comparison')))raw.requiresReal=true;
    const insight=text(raw.insight||s.purpose||b.end,'本镜新增信息');
    const evidence=text(raw.evidence||b.end,'本镜可见证据');
    const key=normalize(insight);
    requirePlan(!seen.has(key),'镜头 '+(i+1)+' 没有新增信息，请合并或重新设计');
    seen.add(key);
    const label=roles[role];
    s.purpose=s.purpose||label+' · '+insight;
    const beat={role,label,insight,evidence};
    if(script?.scene&&plan.workspace.director?.version===2){
      if(raw.hazards!==undefined){
        requirePlan(Array.isArray(raw.hazards)&&raw.hazards.length<=8&&raw.hazards.every(k=>hazardKeys.includes(k)),'请核对本镜动作难点');
        beat.hazards=[...new Set(raw.hazards)];
      }
      if(!raw.requiresReal)beat.aiRisk=productionRisk(script,s,plan.workspace.director?.experience);
    }
    if (raw.range && s.asset) {
      requirePlan(Array.isArray(raw.range) && raw.range.length===2 && raw.range.every(Number.isFinite),'请核对审看区间');
      beat.range=[...raw.range];
    }
    if(raw.cutReason) beat.cutReason=text(raw.cutReason,'单独切镜原因');
    if(raw.motion!==undefined) requirePlan(typeof raw.motion==='boolean','请核对是否需要动态素材');
    beat.motion=!!moving||role==='action'||!!raw.motion;
    if(raw.missing) beat.missing=text(raw.missing,'影响演示且无法核实的关键事实');
    if(beat.motion || raw.effect) beat.effect=planEffect(raw.effect);
    beat.direction=directBeat(need,b,beat,shots[i-1]);
    if(design&&['action','result'].includes(role))beat.direction.composition=design.amplify;
    const guide=shotGuide(plan,s,role);
    if(guide?.reference){
      beat.reference=guide.reference;
      beat.direction.cut=guide.reference.cut+'，本镜须看清'+beat.evidence;
      if(!s.lens)s.lens=(b.study||((plan.workspace.ideas?.[plan.workspace.selected]?.locations||plan.workspace.locations)?.[b.location]?.study))?.camera;
    }
    if(guide?.candidates.length&&!s.asset&&!s.frame)
      raw.candidates=[...(raw.candidates||[]),...guide.candidates].slice(0,100);
    if(!s.lens && need.presentation && !s.asset && !s.frame) {
      const prev=shots[i-1];
      s.lens=prev && (role==='result'||role==='cta') && !b.transition && prev.blocking.end===b.start
        ? prev.lens : beat.direction.shot;
    }
    s.beat=beat;
    if(raw.candidates && !s.asset && !s.frame && !beat.missing) {
      requirePlan(Array.isArray(raw.candidates)&&raw.candidates.length<=100,'请核对候选素材');
      const candidates=raw.candidates.flatMap(c=>{
        const asset=assets.find(a=>a.id===c?.id);
        if(!asset || !['实拍','可剪素材'].includes(asset.role) || asset.pendingRun || asset.instructionsOnly) return [];
        const video=asset.kind==='video';
        if(!video && (asset.kind!=='image'||beat.motion)) return [];
        const [start,end]=Array.isArray(c.range)?c.range:[];
        if(video && !(Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&end<=asset.duration+.001&&end-start>=s.seconds-.001)) return [];
        if(shots.slice(0,i).some(x=>x.asset===asset.id && (!video || start<x.offset+x.seconds-.001 && start+s.seconds>x.offset+.001))) return [];
        if(asset.library&&!asset.library.ranges.some(([a,b])=>start>=a-.001&&start+s.seconds<=b+.001))return [];
        if(c.fit===false||c.visible===false||c.continuous===false&&beat.motion)return [];
        const real=asset.role==='实拍'&&!asset.generated&&!plan.workspace.runs?.some(r=>r.asset===asset.id);
        if(raw.requiresReal&&!real)return [];
        const score=(real?4:0)+(c.fit===true?3:0)+(c.visible===true?3:0)+(c.continuous===true?2:0)+
          (video&&end-start>=s.seconds+.35?1:0);
        return [{asset,score,range:video?[start,end]:undefined,offset:video?start:0,reason:text(c.evidence,'候选素材与本镜匹配的画面依据')}];
      });
      const best=candidates.sort((a,b)=>b.score-a.score)[0];
      beat.selection={examined:raw.candidates.length,eligible:candidates.length,reason:best?.reason||'无匹配的已审素材'};
      if(best) {s.asset=best.asset.id;s.offset=best.offset;beat.matched=best.reason;if(best.range) beat.range=best.range;}
    }
    const a=assets.find(x=>x.id===s.asset);
    if(raw.requiresReal){
      beat.requiresReal=true;
      requirePlan(a?.role==='实拍'&&!a.generated&&!plan.workspace.runs?.some(r=>r.asset===a.id)&&(!beat.motion||beat.range),
        '本镜要求真实证明，请补充同款实拍与有效区间或改用不依赖实测的脚本');
    }
    if(s.asset) {
      requirePlan(a && ['实拍','可剪素材'].includes(a.role) && !a.instructionsOnly && !a.pendingRun,'只能使用已核对的实拍或可剪素材');
      if(beat.range) requirePlan(a.kind==='video' && beat.range[0]>=0 && beat.range[0]<=s.offset && s.offset+s.seconds<=beat.range[1]+.001 && beat.range[1]<=a.duration+.001,'分镜超出已审看区间');
      requirePlan(a.kind==='video'?s.offset+s.seconds<=a.duration+.001:!beat.motion,'已有片段时长不足或静图无法证明动态操作');
      continue;
    }
    if(!beat.motion && (s.frame||s.keyframes?.length)) {
      s.asset=s.frame||s.keyframes[0].id;
      s.offset=0;
      continue;
    }
    if(s.frame || s.keyframes?.length || beat.missing || beat.cutReason || !i || s.reuseUid) continue;
    const prev=shots[i-1],p=prev.blocking;
    const same=p.location===b.location && !b.transition && p.end===b.start &&
      p.handling.camera===b.handling.camera && p.handling.endHands===b.handling.hands &&
      p.handling.finish===b.handling.contact && (prev.lens||'')===(s.lens||'') &&
      JSON.stringify(p.study)===JSON.stringify(b.study);
    if(!same || !prev.beat.motion || prev.beat.missing || (prev.reuseUid && !prev.beat.source)) continue;
    const follows=role==='action'||role==='result'||role==='cta';
    if(!follows || !['action','pain','result'].includes(prev.beat.role)) continue;
    const root=prev.beat.source||prev.uid;
    const start=shots.findIndex(x=>x.uid===root),head=shots[start];
    const source=assets.find(x=>x.id===head.asset);
    const duration=shots.slice(start,i+1).reduce((n,x)=>n+x.seconds,0);
    if(source && (source.kind!=='video'||!head.beat.range||head.offset+duration>head.beat.range[1]+.001)) continue;
    if(source) {
      s.asset=head.asset;
      s.offset=Number((head.offset+duration-s.seconds).toFixed(6));
      s.originalSound=head.originalSound;
      beat.range=[...head.beat.range];
    } else {
      beat.source=root;
      s.reuseUid=root;
    }
    beat.motion=true;
  }
  const demo=selectedScript(plan.workspace)?.demo;
  if(demo){
    // A setup action may intentionally leave the target unchanged.
    const proof=shots.findLast(s=>s.beat.role==='result') ??
      shots.findLast(s=>s.beat.role==='action') ?? shots.findLast(s=>s.beat.role==='detail');
    if(proof){
      proof.beat.demoProof=true;
      if(local){
        const action=shots.slice(0,shots.indexOf(proof)+1)
          .findLast(s=>s.beat.role==='action'&&s.beat.effect?.expected==='change');
        if(action)action.beat.localProof={...local,phase:'contact'};
        if(proof!==action)proof.beat.localProof={...local,phase:'result'};
      }
      if(design)proof.beat.proofFocus={...(local?{contact:local.contact,change:local.change,limit:local.limit}:{}),benefit:design.beats.benefit,trace:design.beats.trace,
        checks:design.checks,alternatives:design.alternatives,boundary:design.boundary};
    }
  }
  requirePlan(shots.some(s=>['action','result','detail'].includes(s.beat.role)),'缺少产品使用或效果证据');
}
export function storyIssue(shots,i) {
  const s=shots[i],b=s.beat;
  if(!b) return '';
  if(b.motion && s.asset && s.asset===s.frame) return '静态起帧无法证明动作';
  if(b.range && (s.offset<b.range[0] || s.offset+s.seconds>b.range[1]+.001)) return '片段超出已审看区间';
  if(!b.motion && s.blocking.start!==s.blocking.end) return '动作已改变，请重排分镜和制作方式';
  if(b.missing) return '无法确认演示依据 · '+b.missing;
  const prev=shots[i-1];
  if(b.source && (!prev || (prev.uid!==b.source && prev.beat?.source!==b.source) ||
    s.reuseUid!==b.source || s.blocking.transition || prev.blocking?.location!==s.blocking.location ||
    prev.blocking?.handling?.camera!==s.blocking.handling.camera || (prev.lens||'')!==(s.lens||'')))
    return '连续动作顺序或机位已变，请重新规划素材区间';
  if(prev?.beat && b.role!=='cta' && !b.cutReason && prev.blocking?.location===s.blocking.location &&
    normalize(prev.beat.evidence)===normalize(b.evidence) &&
    prev.blocking.start===s.blocking.start && prev.blocking.end===s.blocking.end)
    return '重复展示同一状态和证据，请合并镜头或交代新信息';
  return '';
}
export function method(plan,s) {
  if(!s.beat) return;
  const route=selectRoute(plan,s);
  if(route.mode==='redesign')return route.reason;
  if(s.beat.missing) return '待核实 · '+s.beat.missing;
  if(s.beat.source) return '连续取段 · 跟随镜头 '+(plan.shots.findIndex(x=>x.uid===s.beat.source)+1);
  if(s.asset) return '沿用素材 · '+s.offset+'–'+Number((s.offset+s.seconds).toFixed(3))+' 秒';
  if(s.reuseUid) return '复用已有镜头';
  if(s.beat.motion&&s.beat.aiRisk?.level==='高')return '高难度 · '+s.beat.aiRisk.mitigation;
  if(!s.beat.motion) return '静帧直用 · 无需视频';
  if(plan.shots.some(x=>x.beat?.source===s.uid)) return '连续拍摄 · 一条素材分段剪辑';
  return '独立动作 · 首帧转视频';
}
