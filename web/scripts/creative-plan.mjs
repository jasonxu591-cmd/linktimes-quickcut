// Only the connected creator sees this plan. Reviewer packets are assembled
// separately, from the script and its original evidence.
import {directionPlan,directionGuide} from './directing.mjs';
import {productInsight} from './product-insight.mjs';
import {effectOptions,effectDesign} from './effect-design.mjs';
import {changeGuide} from './creative-path.mjs';
import {draftDirector} from './director-checks.mjs';

export const discoveryInstructions='按 docs/创作技能.md 导演协议在独立 contextId 下先分析新品。先交 change={action:"discover",variationCount,market,director}，此步只分析，下一待办 concepts 自动进入脚本。按导演协议核对本品事实、边界、原片库存、参考节拍和当地观察。director.uses 写出不同消费者真实会遇到的事件，每条 {fact,operation,trigger,obstacle,next,objection,counterexample,refs}。fact 为本品事实的零基下标，operation 按演示作用选择 display、experience、fit、displace、collect、transfer、transform 或 protect。有操作依据时至少提出一个具体使用设想。trigger 为具体时刻，obstacle 为当前阻碍，next 为产品介入后能继续的事，objection 为不买理由，counterexample 为能推翻卖点的现象。refs 只填对应市场来源编号。使用设想不是实测。没有操作依据时从选购判断或待验证用途出发，不虚构功能。不生成素材。';
export const writingInstructions='按 insight.opportunities 和 directing.assignments 设计差异化脚本。先用一个具体生活事件解释为什么值得买，演完产品带来的改变，最后回到人能做的下一件事。对照 takeaway、counterexample 和 effect，静音也应看懂。脚本选择来源情境时在 opportunity.use 填对应零基下标，保持 fact 一致。若没有可用的现成情境，可另拟有资料依据的新事件。实测待核与主稿分开，不能用使用动作代替声称的功效。参考片只学节奏和证据呈现，不复刻具体内容。按导演协议每条给出 candidateId、fact、location、demo、scene，scene.pitch 用 hook、turn、payoff 和 form 体现不同切入点。候选之间改变购买理由和可见结果，不能只换场景或文案。';

export function needsDiscovery(plan,config){
  const w=plan.workspace;
  return config?.creativePipeline===1&&['creative','auto'].includes(w.route||config.kind)&&
    !w.discovery&&!w.director&&!w.ideas?.length&&!w.batchChild&&!plan.shots.length&&
    plan.assets.some(a=>['产品外观','使用说明'].includes(a.role));
}

// Vary the proof itself. A generic route like "shape" must not invent a
// deformation, exposure or material change absent from the inspected facts.
const results={display:['position'],experience:['control','access'],fit:['position','access'],
  displace:['move','position'],transform:['shape'],protect:['surface'],collect:['move'],transfer:['surface','move']};
const byRoute={
  reveal:['use','friction','observed','objection'],constraint:['use','alternative','operation'],
  decision:['objection','structure'],handoff:['observed','use','alternative'],
  ritual:['alternative','use','operation'],sensory:['observed','operation','use']
};
function beatFor(beats,roles,index){
  for(const role of roles){
    const choices=beats.filter(b=>b.role===role);
    if(!choices.length)continue;
    const {video,range,cut,why,seconds,adapt}=choices[index%choices.length];
    return {video,range,cut,why,seconds,role,adapt};
  }
}
// For a described life event, derive an actual sequence before the writer
// proposes dialogue. A suggested next step must remain a question until observed.
function sequence(route,o,fact,effect){
  if(!o.trigger)return;
  const {trigger,obstacle,next,objection,counterexample}=o;
  const moment=trigger+'，'+obstacle;
  const turn=fact.text+'。'+(effect?.contrast||o.verify);
  const check='回到「'+next+'」这一步，检查是否仍有「'+counterexample+'」';
  const angles={
    reveal:['看似能继续「'+next+'」，却遇到「'+obstacle+'」',turn,check],
    constraint:[moment,'保持原限制不变。'+turn,check],
    decision:[objection,'在「'+moment+'」时拍清「'+fact.text+'」',check],
    handoff:['先让接手的人检查能否「'+next+'」','回看「'+moment+'」。'+turn,'交给下一位使用者前，排除「'+counterexample+'」'],
    ritual:['准备「'+next+'」时被打断。'+moment,turn,check],
    sensory:['近看「'+fact.text+'」过程中最可辨认的一步',effect?.contrast||o.verify,'拉开看「'+obstacle+'」是否解除。'+check]
  };
  const [hook,action,payoff]=angles[route]||[moment,turn,check];
  return {hook,action,payoff};
}
function bind(cards,insight,w){
  const seen=new Set(),usage=new Map(),past=w.scouting?.history||[];
  const facts=insight.facts,beats=w.director?.beats||[];
  const options=insight.opportunities.filter(o=>!['limit','unknown'].includes(o.kind));
  const attempts=new Map(options.map(o=>[o.id,past.filter(x=>
    (o.obstacle&&x.pain===o.obstacle)||(o.next&&x.benefit===o.next)).length]));
  const operations=new Map();
  for(const o of options.filter(x=>x.kind==='use'&&x.operation)){
    if(!operations.has(o.fact))operations.set(o.fact,new Set());
    operations.get(o.fact).add(o.operation);
  }
  if(!options.length)return cards;
  if(!facts.some(f=>['operation','result'].includes(f.kind)))cards=cards.filter(c=>c.route==='decision');
  return cards.map((card,i)=>{
    const priority=byRoute[card.route]||[];
    function cost(o){
      const n=priority.indexOf(o.kind);
      const f=facts[o.fact];
      const attempted=attempts.get(o.id);
      return (seen.has(o.id)?100:0)+attempted*12+(usage.get(o.fact)||0)*2+
        (n<0?8:n)+(o.kind==='use'?-5:0)+(o.refs.length?-1:0)+
        (f.kind==='structure'&&card.route!=='decision'?6:0);
    }
    const o=options.reduce((best,x)=>cost(x)<cost(best)?x:best);
    seen.add(o.id);
    usage.set(o.fact,(usage.get(o.fact)||0)+1);
    const fact=facts[o.fact];
    const known=operations.get(o.fact);
    const operation=fact.kind==='structure'?'display':o.operation||(known?.size===1?[...known][0]:undefined);
    const effect=effectOptions(operation);
    const allowed=results[operation]||[];
    const result=allowed.length?(allowed.includes(card.exploreResult)?card.exploreResult:allowed[i%allowed.length]):undefined;
    const decision=o.objection||o.why;
    const structure=fact.kind==='structure';
    const takeaway=structure?'看清「'+fact.text+'」，判断哪些选购顾虑仍未解决':o.next||o.verify;
    const story=structure?{hook:o.objection||o.question,action:fact.text,payoff:takeaway}:
      sequence(card.route,o,fact,effect);
    const opening=story?.hook||(card.route==='decision'?decision:o.location||o.question);
    const reference=beatFor(beats,operation==='display'?['detail']:['action','result'],i);
    const goal=structure?'帮助购买者识别本品结构。功能和实际适配情况另行验证':card.goal;
    const use=structure&&o.operation&&o.operation!=='display'?undefined:o.use;
    return {...card,opportunity:o.id,use,fact:o.fact,refs:o.refs,operation,goal,story,
      question:o.question,opening:story?opening:card.opening+' · '+opening,exploreResult:result,
      action:fact.text,payoff:story?.payoff||takeaway,takeaway,objection:decision,counterexample:o.counterexample||o.verify,
      effect,reference,shot:[card.shot,effect?.amplify,o.verify].filter(Boolean).join('。')};
  });
}

export function creativeDirections(w){
  const director=w.director;
  // A changed country invalidates former market references until reanalysis.
  const insight=productInsight(!w.market&&director?.uses?{...director,uses:[]}:director,w.market);
  const directing=directionPlan(w.target&&!w.scouting?{...w,scouting:{target:w.target}}:w);
  directing.assignments=bind(directing.assignments,insight,w);
  return {insight,directing};
}

export function conceptBrief(w){
  const {key,target,market,director}=w.discovery;
  return {phase:'concepts',key,target,...director,market,...creativeDirections(w.discovery),
    instructions:'提交 change={action:"ideas",discoveryKey:key,opportunities}，沿用已核对事实和目标数量，不重复提交 director、market。'+writingInstructions+directionGuide+changeGuide};
}

// Derived on every read. No modifications to signed ideas or previous reviews.
export function creativePlan(w){
  if(w.discovery)return {...creativeDirections(w.discovery),effects:[]};
  if(w.director?.version!==2)return;
  const director=draftDirector(w);
  const effects=(w.ideas||[]).flatMap((item,index)=>{
    const result=effectDesign(item,index===w.selected?director:w.director);
    return result?[{id:item.candidateId,index,...result}]:[];
  });
  return {...creativeDirections(w),effects};
}
