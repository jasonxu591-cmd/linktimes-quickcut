import {crowded} from './creative-path.mjs';
import {designBrief} from './buyer-proof.mjs';
// These are storytelling choices, not evidence of product performance.
const routes={
 reveal:'打开被遮住的位置或揭示遗漏，结束时回到同一参照点',
 constraint:'展示双手、空间或姿势受限的时刻，同框交代产品改变了哪一步',
 decision:'还原购买时的一个疑问，用可见事实帮用户作决定',
 handoff:'从他人使用或交接时的尴尬切入，回到对方关心的结果',
 ritual:'在日常活动里找一个总被打断的步骤，演完如何继续原来的事',
 sensory:'用接触点和变化边界做视觉回报，静音也能认出产品的作用'
};
export const directionGuide='每轮先设计日常任务受阻和恢复的完整过程。保留同一参照，拍清产品独立改变后人能继续做的下一步，不把微小局部变化本身当成购买理由。'+designBrief+'按 directing.assignments 分配不同创意，缺乏依据的路线改选其他项。每条选一个本品操作事实，用具体触发事件和独立可见的生活收益兑现开头，不能用同一个动作换背景。先按 directing.assignments 的 mode 和 goal 选尚能入组的内容，避开 avoidPairs 中的动作与结局组合。若操作依据只有一种，改变它解决的生活任务及可见结果，不能凭空添加能力。再按 opening、payoff 和 shot 设计镜头。先剔除 saturated 中重复失败的收益，定向修复另行处理。无操作依据时不硬套指定变化。先读 directing，优先选 priority 中尚未覆盖的路线。为不同消费事件各设计起因、介入、结局。先写拿掉产品后做不到哪一步，再写镜头。用近景、固定参照和前后反差突出正常使用变化，保留真实残余；辅助动作单独交代。不可把收尾、光线或剪辑产生的效果算给产品。';
export const attributionGuide='watch 另填 inference（布尔，画面或口播是否把观察推断为成因、材质、诊断或持续性能，例如不动就判定掉漆。此类判断须 measured 或 comparison，除非只作为问题且没有给出结论）、route（'+Object.keys(routes).join('/')+'，按实际叙事分类）、resultType（move 位移、shape 形态、surface 表面、position 位置、access 接触范围、control 操作控制、other 其他）、owner（product 产品直接产生、assisted 产品先产生独立收益再人工收尾、external 主要靠人手或剪辑）、benefitFrame（收尾前可见且有购买价值的瞬间，至少六字）。assisted 再填 finish 写人工贡献，至少六字。相同作用与收尾要统一归类。局部露底、压弯或移开不等于清除、持续受压、恢复光泽或实测性能。';
export function attribution(w){
 const valid=x=>typeof x==='string'&&x.trim().length>=6&&x.length<=400;
 if(typeof w.inference!=='boolean'||!Object.hasOwn(routes,w.route)||!['move','shape','surface','position','access','control','other'].includes(w.resultType)||
    !['product','assisted','external'].includes(w.owner)||!valid(w.benefitFrame)||
    (w.owner==='assisted'&&(!valid(w.finish)||w.finish.trim()===w.benefitFrame.trim())))
   throw Object.assign(Error('请独立核对叙事、作用类型、收尾前收益和辅助动作'),{status:400});
 return {inference:w.inference,route:w.route,resultType:w.resultType,owner:w.owner,benefitFrame:w.benefitFrame,
   ...(w.owner==='assisted'?{finish:w.finish}:{})};
}
const watch=x=>x.assessment?.insight?.watch;
const openings={
 reveal:'先拍看似完成的生活任务，再露出仍未解决的一处',
 constraint:'让被占用的手、物件或空间和产品始终同框',
 decision:'先拍会让人放弃购买的具体顾虑，再从使用者视角回答',
 handoff:'先给接收者验收的细节，再倒回操作起点',
 ritual:'先拍被打断的下一步，结尾回到原任务',
 sensory:'第一拍给局部变化，拉开看全貌与真实边界'
};
const payoffs={
 move:'从分散到可处理的位置，展示去向和仍需做的收尾',
 shape:'保留外部参照，展示形变后能做的事',
 surface:'同光同角度停在变化边界，保留未触及部分',
 position:'让目标与参照同时入画，交代位置改变的用途',
 access:'从原本受限的一侧展示如何触达及触达后的收益',
 control:'保持操作连续，展示操作者能同时继续哪件事'
};
function failedPatterns(history){
 const groups=new Map();
 for(const h of history){
   const w=h.watch;
   if(!h.reasons?.length||!w?.resultType||!w.driver)continue;
   const key=w.driver+'|'+w.resultType;
   const group=groups.get(key)??{driver:w.driver,result:w.resultType,examples:[]};
   group.examples.push({id:h.id,benefit:h.benefit,reason:h.reasons[0]});
   groups.set(key,group);
 }
 return [...groups.values()].filter(x=>x.examples.length>=2);
}
export function directionPlan(w={}){
 const s=w.scouting,ideas=w.ideas||[],history=s?.history||[];
 const saturated=failedPatterns(history);
 const visualLoad=new Map();
 for(const h of history){
   if(!h.frames?.[1]||!h.frames[2])continue;
   const key=JSON.stringify(h.frames.slice(1));
   const v=visualLoad.get(key)??{action:h.frames[1],ending:h.frames[2],ids:[]};
   v.ids.push(h.id);
   visualLoad.set(key,v);
 }
 const avoidPairs=[...visualLoad.values()].filter(v=>v.ids.length>1||ideas.some(i=>v.ids.includes(i.candidateId)));
 const modes=['outcome','sensory','story','objection'];
 const missingModes=modes.filter(m=>!ideas.some(i=>watch(i)?.mode===m));
 const briefs=[...new Set([...missingModes,...modes])].filter(mode=>
   !crowded(ideas,{assessment:{insight:{watch:{mode}}}},s?.target??5));
 const cards=Object.entries(routes).map(([route,design])=>{
   const used=ideas.filter(i=>watch(i)?.route===route).length;
   const attempts=history.filter(h=>h.watch?.route===route);
   return {route,design,used,tried:attempts.length,objection:attempts.at(-1)?.objection};
 }).sort((a,b)=>a.used-b.used||a.tried-b.tried);
 // Prefer untested pairs, then least used routes. Never invent capabilities.
 const effects=['move','shape','surface','position','access','control'];
 const motives=['relief','control','comfort','confidence','social','pleasure','routine'];
 const load=k=>ideas.filter(i=>watch(i)?.driver===k).length*100+history.filter(h=>h.watch?.driver===k).length;
 motives.sort((a,b)=>load(a)-load(b));
 const assignments=[],seen=new Set();
 for(const card of cards){
   if(s?.target>=3&&card.used>=Math.ceil(s.target/3))continue;
   const options=effects.filter(k=>!(s?.target>=3&&ideas.filter(i=>watch(i)?.resultType===k).length>=Math.ceil(s.target/2))&&!seen.has(k)&&!ideas.some(i=>watch(i)?.route===card.route&&watch(i)?.resultType===k));
   const cost=k=>ideas.filter(i=>watch(i)?.resultType===k).length*8+history.reduce((n,h)=>n+(h.watch?.resultType===k?(h.watch.route===card.route?4:1):0),0);
   const result=options.sort((a,b)=>cost(a)-cost(b))[0];
   if(!result)continue;
   seen.add(result);
   const fresh=motives.findIndex(driver=>!saturated.some(x=>x.driver===driver&&x.result===result));
   const [driver]=motives.splice(Math.max(0,fresh),1);
   const last=history.filter(h=>h.watch?.route===card.route&&h.reasons?.length).at(-1);
   const mode=briefs[assignments.length%briefs.length];
   const goal={outcome:'让产品独立改变一个有代价的生活结果，结尾回到原任务',
     sensory:'从变化最清楚的一瞬开始，连续交代发生过程，不能只换颜色或物料',
     story:'用具体生活冲突开始，让人看到产品介入后可以继续做什么',
     objection:'用可观察的反例检验购买顾虑，给出适用边界'}[mode];
   assignments.push({mode,goal,route:card.route,question:card.design,exploreDriver:driver,exploreResult:result,
     opening:openings[card.route],payoff:payoffs[result],
     shot:last?.watch?.proofRead?.solves===false
       ?'先解决上次缺口：'+last.watch.proofRead.nextStep+'。从下一步倒推产品独立改变的画面'
       :'先定静音可辨的结果，再倒推接触、起因和与结果同步的购买理由',
     avoid:history.filter(h=>h.watch?.route===card.route&&h.reasons?.length).slice(-2).map(h=>h.watch.benefitFrame).filter(Boolean)});
 }
 return {assignments,avoidPairs,missingModes,saturated,cards,priority:cards.filter(c=>!c.used).map(c=>c.route),
   operations:w.director?.facts?.filter(f=>f.kind==='operation').map(f=>f.text)||[],
   occupied:ideas.map(i=>({route:watch(i)?.route,change:watch(i)?.resultType,finish:watch(i)?.finish})),
   missing:s?s.target-ideas.length:undefined};
}
export function repeatedStory(a,b){
 const x=watch(a),y=watch(b);
 if(!x?.route||!y?.route)return false;
 return x.resultType===y.resultType&&
   (x.route===y.route||x.owner==='assisted'&&y.owner==='assisted'&&x.effectKey===y.effectKey);
}
export function repairPlan(items,results){
 return results.flatMap((r,i)=>{
   if(r.passed||r.frozen)return [];
   const x=items[i],a=watch(x);
   const redesign=r.reasons.some(v=>/重复|雷同|同构|缺乏依据|反向证明|素材不可行/.test(v));
   return [{id:x.candidateId,problem:r.reasons,preserve:preserveBeats(x),fix:r.fix,retain:x.script.demo?.basis,
     buyerQuestion:a?.buyerQuestion??{pain:x.script.demo?.pain,benefit:x.script.demo?.benefit,reason:x.assessment?.path?.reason},beforeFinish:a?.benefitFrame,action: redesign?
       '换开头事件、动作呈现和收尾，优先展示产品独立产生的收益。需要换功效或场景时走补稿':
       '只改退回项，核对台词、动作及收尾同步',
     motionGuide:'新增局部变化须同步提交 scene.motion 的 contact、change、trace、limit，contact 和 change 分别与当前 action、after 一致。对位后另有作用须附 motion.operation 和 motion.basis，引用另一条本品操作事实。只改当前脚本，原 demo、条件和审批不可改。',
     redesign,avoid:items.filter((_,j)=>i!==j).map(y=>watch(y)?.benefitFrame).filter(Boolean)}];
 });
}

// The rewrite desk sees the strong beats. The anonymous reviewer never sees old grades.
export function preserveBeats(item){
 const a=item.assessment,g=a?.insight?.grades||{},s=item.script;
 return {reason:a?.path?.reason,benefit:s.demo?.benefit,
   hook:g.stop?.[0]>=3?s.opening:undefined,
   suspense:g.stay?.[0]>=3?s.action:undefined,
   payoff:g.reward?.[0]>=3?s.after:undefined,
   instruction:'保留能让人停留的事件、购买疑问和兑现方式。只修具体缺口；若原画面不可信，改用同一购买理由的另一种证明。'};
}
export function revisionLoss(original,next){
 const a=original?.assessment,b=next.assessment;
 if(!a?.value||a.value.score<80||!(a.creative?.score>=2.5))return [];
 const losses=[];
 if(a.value.score-b.value.score>=10)losses.push('商业分下降至少10分');
 if(a.creative.score-b.creative.score>=0.75)losses.push('吸引力下降至少0.75');
 for(const [k,label] of Object.entries({intent:'购买欲',reward:'结果兑现',stop:'开场吸引力',stay:'继续观看'})){
   if(a.insight.grades[k]?.[0]>=3&&b.insight.grades[k]?.[0]<3)losses.push(label+'跌破3分');
 }
 if(b.insight.watch?.retention?.kept===false)losses.push('原购买理由丢失');
 return losses;
}
