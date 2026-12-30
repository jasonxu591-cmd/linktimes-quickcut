import {readUses} from './product-insight.mjs';
import {directionPlan,directionGuide} from './directing.mjs';
import {changeGuide,motionFact} from './creative-path.mjs';
import {assess,discovery,sceneSpec,branchScenes,draftDirector} from './director-checks.mjs';
// Observations come from the connected agent. Never treat a style clip as SKU evidence.
const check=(v,m)=>{if(!v)throw Object.assign(Error(m),{status:400})};
const field=(x,k)=>{check(typeof x==='string'&&x.trim().length>=2&&x.length<=300,'请核对导演依据 '+k);return x.trim()};
const roles=['pain','action','detail','result','cta'];
const source=a=>!a.generated&&!a.pendingRun&&['产品外观','使用说明','实拍'].includes(a.role);
const refs=assets=>assets.filter(a=>a.role==='风格参考'&&a.kind==='video');
const range=(r,a)=>Array.isArray(r)&&r.length===2&&r.every(Number.isFinite)&&r[0]>=0&&r[1]>r[0]&&r[1]<=a.duration;
export function evidenceBrief(assets,brief,market){
  const name=assets.find(a=>a.role==='产品外观')?.name||brief;
  return {evidence:assets.filter(source).map(a=>a.id),references:refs(assets).map(a=>({id:a.id,duration:a.duration})),
    searches:['日常替代办法','购买前顾虑和差评','本地达人使用演示与口头表达'].map(t=>[market?.country||brief,market?.language,name,t].filter(Boolean).join(' · '))};
}
export function intake(assets,brief,market){
  return {...evidenceBrief(assets,brief,market),directing:directionPlan(),discovery:discovery(),
    instructions:directionGuide+changeGuide+'宿主传独立 contextId，候选池需先发散不同人群、真实生活事件、情绪代价、结构发现、结果满足和日常技巧，说明分享对象，依据现有资料为每个主稿名额提出无需客户补拍的方向，检查库存条件。展示产品事实或操作时只讲已知内容。无同条件原片的高价值实测方向单列储备，不计入主稿。先想消费者一眼能懂的购买理由，把重复实验留在验收记录，片内保留足以支持承诺的证据。避免所有创意都靠贬低替代办法，包含小众强需求。每条 scene.pitch 提交 form、hook、turn、payoff，静音看开头、动作与结果都要能区分。不要主动评分。商业动机填 scene.motive，动作难点填 scene.hazards。先问主张是否只需说明结构或如何使用。依据说明可以演示步骤或识别特征，不许暗示已实测。真实功效、特定尺寸适配、连续表现和公平比较才需实证。缺实拍时并行考虑仍有购买理由的示意方向，禁止只改标签规避取证。规划先看 campaign，补拍优先级与可先做方向分开。按作用方式展开日常、替代受阻、失效边界。新品每条给 scene={condition,baseline,check,fallback,claim}，claim 为 structure、process 或 performance。先读本品结构、接触方式和失效边界，再查目标市场、逐段审听参考。按 docs/创作技能.md 的导演协议提交 director、market 和 candidates。禁止以通用商品表现冒充本品实测。'};
}
export function direct(raw,assets,market,required=false){
  if(!raw&&!required)return;
  check(raw&&Array.isArray(raw.facts)&&raw.facts.length>0&&raw.facts.length<=40,'先提交本品事实和导演拆解');
  const facts=raw.facts.map(f=>{
    const a=assets.find(x=>x.id===f.asset&&source(x));
    check(a&&['structure','operation','limit','result'].includes(f.kind),'产品事实只能绑定本品资料或实拍');
    if(f.kind==='result')check(a.role==='实拍'&&a.kind==='video','实测结果必须来自本品实拍视频');
    if(a.kind==='video')check(range(f.range,a),'请定位本品证据时间段');
    return {kind:f.kind,role:a.role,asset:a.id,text:field(f.text,'观察'),range:a.kind==='video'?f.range:undefined};
  });
  check(facts.some(x=>x.kind==='structure'),'请定位商品结构或可识别特征');
  check(!raw.unknowns||Array.isArray(raw.unknowns)&&raw.unknowns.length<=30,'请列出需要确认的关键事实');
  const unknowns=(raw.unknowns||[]).map(x=>field(x,'未知项'));
  check(unknowns.length||facts.some(x=>x.kind==='limit'),'请说明适用边界或仍需验证的条件');
  const beats=[];
  check(!raw.inventory||Array.isArray(raw.inventory)&&raw.inventory.length<=300,'请核对镜头清单');
  check(!raw.references||Array.isArray(raw.references)&&raw.references.every(x=>refs(assets).some(a=>a.id===x.video)),'只能拆解已分类的风格参考视频');
  for(const a of refs(assets)){
    const rows=raw.references?.filter(r=>r.video===a.id)||[];
    const skip=raw.excluded?.find(r=>r.video===a.id);
    if(!rows.length&&skip){field(skip.reason,'排除参考的理由');continue}
    check(rows.length>=2&&rows.length<=100,'每条采用的参考至少拆解两个有效节拍，不能读取时记录原因');
    let end=0;
    for(const r of rows){
      check(roles.includes(r.role)&&range(r.range,a)&&r.range[0]>=end,'参考区间重叠、越界或职责不明');
      end=r.range[1];
      const beat={role:r.role,video:a.id,range:r.range,seconds:+(end-r.range[0]).toFixed(3)};
      for(const k of ['visual','sound','cut','why','adapt'])beat[k]=field(r[k],k);
      check(beat.visual!==beat.adapt,'请把参考动作改写为本品的拍摄方案');
      beats.push(beat);
    }
  }
  const readings=market?.sources||[];
  const web=readings.filter(x=>x.url);
  const gap=web.length?undefined:field(raw.researchGap,'未能核实当地市场的原因');
  const inventory=readInventory(raw.inventory||[],assets);
  return {research:localResearch(market),facts,...(raw.uses?{uses:readUses(raw.uses,facts,market)}:{}),unknowns,beats,inventory,gap,excluded:refs(assets).flatMap(a=>beats.some(r=>r.video===a.id)?[]:[{video:a.id,reason:raw.excluded.find(x=>x.video===a.id).reason}]),
    market:market?.status||'待验证假设',country:market?.country,language:market?.language};
}
export function readInventory(rows,assets){
  check(Array.isArray(rows)&&rows.length<=300,'请核对补充实拍清单');
  return rows.map(c=>{
    const a=assets.find(x=>x.id===c.id);
    check(a&&['可剪素材','实拍'].includes(a.role)&&!a.pendingRun&&!a.instructionsOnly&&roles.includes(c.role),'镜头清单只能使用已授权可剪素材');
    check(a.kind==='image'||a.kind==='video'&&range(c.range,a),'请定位可剪区间');
    return {id:a.id,real:a.role==="实拍"&&!a.generated,condition:c.condition?field(c.condition,"实拍条件"):undefined,role:c.role,range:c.range,location:field(c.location,'素材地点'),evidence:field(c.evidence,'可见证据'),
      target:field(c.target,'作用对象'),fit:c.fit===true,visible:c.visible===true,continuous:c.continuous===true};
  });
}
export function concept(c,director,market){
  const d=c.script?.demo;
  if(director?.version===2)check(d,'新品须逐条说明演示作用与结果');
  if(!d||!director)return c;
  if(director.version===2)check(c.locations?.[0]?.place&&market?.country===c.locations[0].market,'请绑定本地使用情境');
  const sources=market?.sources||[],ids=c.strategy?.refs||[];
  const local=sources.filter(r=>r.url&&ids.includes(r.id));
  const verified=director.facts.some(f=>f.kind==='result'&&f.text===d.basis);
  const demo={...d};
  if(d.support==='observed')check(verified,'观察结果缺少本品实拍，请改为资料依据或可行性试验');
  if(d.support==='documented')check(director.facts.some(f=>['operation','result','structure'].includes(f.kind)&&f.text===d.basis&&(f.kind!=='structure'||d.operation==='display')),'用途无本品依据，请先按推测进入试验');
  const format=c.script.format||({fit:'mechanism',protect:'comparison',experience:'routine',display:'detail',transform:'result'}[d.operation]||'process');
  const test=c.script.test||[d.destination,'排除'+d.counterexample].join('，');
  const opening=c.script.opening||({mechanism:'先看接合处',result:'先看结果差异',detail:'近看决定选择的细节',routine:'从日常步骤切入',comparison:'还原替代办法的局限'}[format]||'先展示问题')+' · '+d.pain;
  const strategy={...c.strategy,variable:c.strategy?.variable||d.pain,
    hypothesis:c.strategy?.hypothesis||[local[0]?.observation||d.pain,d.benefit].join(' → '),proof:c.strategy?.proof||test};
  const proof=director.beats.some(b=>['result','action'].includes(b.role)&&b.video===c.locations?.[0]?.study?.video);
  const available=director.inventory.some(x=>x.fit&&x.visible&&x.target===d.target&&x.location===c.locations?.[0]?.place);
  const estimate=[verified&&d.support==='observed'?5:4,d.destination!==d.counterexample?4:2,local.some(r=>r.topic==='objection'||r.topic==='alternative')?5:local.length?4:3,available?5:proof?4:3];
  if(director.version===2){
    const scene=sceneSpec(c.script.scene??c.scene);
    strategy.metric??=d.operation==='fit'?'商品点击':'前三秒留存';
    const script={...c.script,demo,format,test,opening:c.script.opening||scene.pitch?.hook||opening,scene};
    if(scene.motion)check(director.facts.some(f=>f.kind==='operation'&&f.text===d.basis),'局部变化示意须有本品明确操作依据');
    if(scene.motion?.basis)check(['fit','experience'].includes(d.operation)&&d.support==='documented'&&
      scene.claim==='process'&&motionFact(script,director),'附加动作须绑定另一条本品操作事实，不能将对位当成作用依据');
    const assessment=assess({...c,script,strategy},director,market);
    return {...c,script,strategy,assessment,rank:assessment.rank};
  }
  const rank=c.rank?estimate.map((n,i)=>Math.min(n,c.rank[i])):estimate;
  return {...c,rank,strategy,script:{...c.script,demo,format,test,opening}};
}
export function shotGuide(plan,s,role){
  const w=plan.workspace,d=draftDirector(w);
  if(!d)return;
  const selected=w.ideas?.[w.selected],location=(selected?.locations||w.locations)?.[s.blocking.location];
  const study=s.blocking.study||location?.study;
  const demo=(selected?.script||w.productScript)?.demo;
  const reference=d.beats.filter(x=>x.role===role&&study?.video===x.video&&study.range[0]<x.range[1]&&x.range[0]<study.range[1])
    .sort((a,b)=>Math.abs(a.seconds-s.seconds)-Math.abs(b.seconds-s.seconds))[0];
  check(!study||d.beats.some(x=>x.video===study.video&&x.range[0]<study.range[1]&&study.range[0]<x.range[1]),'所用参考片段未经拆解');
  const candidates=d.inventory.filter(c=>c.role===role&&c.target===demo?.target&&c.location===location?.place&&
    (!selected?.assessment?.real||!['action','result'].includes(role)&&!(role==='pain'&&selected.script.scene.path?.test==='comparison')||c.real&&c.condition===selected.script.scene.condition));
  if(study&&d.beats.some(x=>x.video===study.video&&x.role===role))
    check(reference,'当前参考区间与镜头职责不匹配，请按已拆解的节拍核对取段');
  return {reference,candidates};
}
export function selectRoute(plan,s){
  const b=s.beat;
  if(!b)return;
  const failures=(plan.workspace.sceneReviews||[]).filter(r=>r.uid===s.uid);
  const failed=failures.slice(failures.findLastIndex(r=>r.verdict==='pass')+1).filter(r=>r.verdict==='fail');
  if(b.missing)return {mode:'verify',reason:b.missing};
  if(b.source||s.reuseUid)return {mode:'continuous',reason:'动作连续，跟随前镜取段'};
  if(s.asset&&!failed.some(r=>r.asset===s.asset))return {mode:'reuse',reason:b.matched||'已指定可剪素材'};
  if(b.requiresReal)return {mode:'real',reason:'实测证明不可合成'};
  if(new Set(failed.map(r=>r.asset).filter(Boolean)).size>=2)return {mode:'redesign',reason:'不同素材连续失败，先改拍法或换来源'};
  if(s.asset)return {mode:'repair',reason:'当前素材已退回，先修复问题再复核'};
  if(!b.motion)return {mode:'still',reason:'单帧能说明信息，无需生成视频'};
  if(plan.shots.some(x=>x.beat?.source===s.uid))return {mode:'sequence',reason:'一次完成动作，按连续区间取段'};
  return {mode:'motion',reason:'需要看清状态变化，先核对起帧再做动态'};
}

// Build distinct proposals from observed situations. Never invent a use or a testimonial.
export function proposals(rows,director,market){
  check(Array.isArray(rows)&&rows.length>0&&rows.length<=36,'请提供可观察的候选情境');
  if(director.version===2)rows=branchScenes(rows);
  check(rows.length<=36,'展开后最多 36 个候选');
  return rows.map(r=>{
    const demo=r.demo,location=r.location;
    const fact=director.facts[r.fact];
    check(fact&&demo&&location&&location.market===market.country,'请绑定本品事实和目标市场场景');
    const use=Number.isInteger(r.use)?director.uses?.[r.use]:undefined;
    if(r.use!=null){
      check(use&&use.fact===r.fact,'使用情境与产品事实不一致');
      check(!use.operation||use.operation===demo.operation,'使用情境与演示作用不一致，改变作用时请另立假设');
    }
    const target=field(demo.target,'动作对象'),pain=field(demo.pain,'具体阻碍');
    const mechanism=field(r.mechanism||fact.text,'使用过程');
    const proof=field(demo.destination,'作用结果');
    let scene=r.scene??r.voice?.scene;
    // Supply a concrete default along the selected use, without inventing a
    // new result. A user-written pitch or voice script always takes priority.
    if(director.guided&&scene&&!scene.pitch){
      const display=demo.operation==='display';
      const hook=[use?.trigger||location.trigger,pain].join('，');
      const turn=scene.motion?.contact||mechanism;
      const payoff=[scene.motion?.change||proof,display?demo.benefit:use?.next||demo.benefit].filter(Boolean).join('，');
      scene={...scene,pitch:{form:display?'reply':'story',hook:hook.slice(0,160),turn:turn.slice(0,160),payoff:payoff.slice(0,160)}};
    }
    const c=concept({candidateId:r.candidateId,locations:[location],strategy:{refs:r.refs??use?.refs??[],metric:r.metric,
        ...(use?{hypothesis:[use.trigger,pain,demo.benefit,use.next].join(' → ').slice(0,500)}:{})},
      need:{situation:location.trigger,obstacle:pain,mechanism,proof,basis:fact.text},
      script:{...(director.guided&&scene?.pitch?{action:scene.pitch.turn,after:scene.pitch.payoff}:{}),
        ...r.voice,scene,demo:{...demo,basis:fact.text}},experiment:r.experiment},director,market);
    return {...c,title:(pain+' · '+target).slice(0,80),
      detail:[location.trigger,c.script.opening,c.script.scene?.pitch?.turn,mechanism,proof,c.script.scene?.pitch?.payoff,'避免误判为'+demo.counterexample].filter(Boolean).join(' → ')};
  });
}
export function assertSources(plan){
  const w=plan.workspace,d=w.director;
  if(!d)return;
  for(const f of d.facts){
    const a=plan.assets.find(x=>x.id===f.asset);
    check(a&&source(a)&&a.role===f.role&&!w.runs?.some(r=>r.asset===a.id)&&(!f.range||range(f.range,a)),'本品事实来源已变化，请重新拆解');
  }
  for(const b of d.beats)check(refs(plan.assets).some(a=>a.id===b.video&&range(b.range,a)),'参考依据已变化，请重新拆解');
}

export function directingPrompt(plan,shot){
  const d=plan.workspace.director;
  if(!d)return '';
  const structure=shot.beat?.role==='pain'?'':d.facts.filter(f=>f.kind==='structure').slice(0,3).map(f=>f.text).join('、');
  const w=plan.workspace;
  const scene=(w.ideas?.[w.selected]?.script||w.productScript)?.scene;
  return [scene&&'使用条件为'+scene.condition,scene&&'保持可比基准'+scene.baseline,structure&&'产品出现时保持'+structure,shot.beat?.reference?.adapt].filter(Boolean).join('。');
}
export function localResearch(market){
  const web=market?.sources?.filter(x=>x.url)||[];
  const topics=['alternative','objection','language','opening'];
  const findings=topics.map(topic=>{
    const rows=web.filter(x=>x.topic===topic);
    const domains=new Set(rows.map(x=>new URL(x.url).hostname.replace(/^www\./,'')));
    return {topic,ids:rows.map(x=>x.id),status:domains.size>1?'多站线索':rows.length?'单站线索':'待验证'};
  });
  return {findings,missing:findings.filter(x=>!x.ids.length).map(x=>x.topic)};
}
