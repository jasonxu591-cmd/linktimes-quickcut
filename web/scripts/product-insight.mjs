// The connected agent observes the product. A use is a proposed buyer task,
// never a new SKU fact, even when the host supplies a web citation.
const claimFor={structure:'structure',operation:'process',result:'performance'};
const operations=['display','fit','experience','displace','protect','transfer','collect','transform'];
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]/gu,'');
function check(ok,message){
  if(!ok)throw Object.assign(Error(message),{status:400});
}
export function readUses(raw,facts,market){
  if(raw==null)return [];
  check(Array.isArray(raw)&&raw.length<=24,'每个产品最多提交 24 个具体使用情境');
  const seen=new Set();
  return raw.map(r=>{
    check(Number.isInteger(r?.fact)&&Object.hasOwn(claimFor,facts[r.fact]?.kind),'使用情境须绑定本品结构、操作或结果事实');
    const use={fact:r.fact};
    if(r.operation!=null){
      check(operations.includes(r.operation),'请核对使用情境的作用方式');
      use.operation=r.operation;
    }
    const parts=new Set();
    for(const k of ['trigger','obstacle','next','objection','counterexample']){
      const text=typeof r[k]==='string'?r[k].trim():'';
      check(typeof text==='string'&&text.length<=300&&normalize(text).length>=2&&!parts.has(normalize(text)),
        '分别说明使用触发、现实阻碍、下一步收益、拒买原因和反例，检查 '+k);
      parts.add(normalize(text));
      use[k]=text;
    }
    const key=JSON.stringify([use.trigger,use.obstacle,use.next].map(normalize));
    check(!seen.has(key),'同一使用事件、阻碍和下一步收益只记录一次');
    seen.add(key);
    const refs=r.refs??[];
    check(Array.isArray(refs)&&refs.length<=20&&refs.every(id=>market?.sources?.some(s=>s.id===id)),
      '使用情境引用了不存在的市场观察');
    return {...use,refs:[...new Set(refs)]};
  });
}

// Link only the portion of a physical observation covered by the original
// source. An inventory match is still subject to the downstream shot audit.
function observed(facts,inventory){
  const found=[];
  for(const [index,c] of inventory.entries()){
    if(!(c.real&&c.fit&&c.visible&&c.continuous&&c.condition&&c.role==='result'&&c.range))continue;
    const f=facts.find(x=>x.kind==='result'&&x.role==='实拍'&&x.asset===c.id&&x.range&&
      x.range[0]<c.range[1]&&x.range[1]>c.range[0]);
    if(!f)continue;
    found.push({id:'clip-'+index,kind:'observed',status:'observed',claim:'performance',fact:f.fact,
      refs:[],target:c.target,location:c.location,condition:c.condition,
      range:[Math.max(c.range[0],f.range[0]),Math.min(c.range[1],f.range[1])],
      question:'在'+c.location+'，'+c.target+'出现「'+c.evidence+'」之后，使用者能继续做什么？',
      why:'只在「'+c.condition+'」下有本品结果记录，需看结果是否值得购买',
      verify:'回看同源动作前后，排除剪切、换物及辅助动作的贡献。不能外推到其他使用条件'});
  }
  return found;
}

// A recorded obstacle can seed a demand test without a clean after-shot. A
// matching action does not prove the problem went away or that buyers care.
function obstacles(facts,inventory){
  const usable=inventory.filter(c=>c.real&&c.visible&&c.fit&&c.condition&&c.range);
  const actions=usable.filter(c=>c.role==='action'&&c.continuous).map(c=>({
    clip:c,f:facts.find(x=>x.kind==='operation'&&x.asset===c.id&&x.role==='实拍'&&
      x.range&&x.range[0]<c.range[1]&&x.range[1]>c.range[0])
  })).filter(x=>x.f);
  const result=[];
  for(const pain of usable.filter(c=>c.role==='pain')){
    const match=actions.find(({clip})=>clip.target===pain.target&&clip.location===pain.location&&
      clip.condition===pain.condition&&(clip.id!==pain.id||clip.range[0]>=pain.range[1]));
    if(!match)continue;
    result.push({id:'pain-'+result.length,kind:'friction',status:'hypothesis',claim:'process',
      fact:match.f.fact,refs:[],target:pain.target,location:pain.location,condition:pain.condition,
      source:{asset:pain.id,range:[...pain.range]},
      question:'在'+pain.location+'遇到「'+pain.evidence+'」，「'+match.f.text+'」能让人接着做什么？',
      why:'核对这个阻碍对谁有实际代价，以及原有办法为何不便',
      verify:'保持「'+pain.condition+'」，检查原有阻碍是否仍在，另查实际结果'});
  }
  return result;
}

// A word shared with a local observation is a search lead only. Keep the
// source id and question together, never cite a different topic by position.
function sharedWords(a,b){
  const terms=v=>new Set(Array.from((v||'').normalize('NFKC').toLowerCase().matchAll(
    /(?=(\p{Script=Han}{2}))|\p{Script=Latin}{4,}/gu),m=>m[1]||m[0]));
  const left=terms(a);
  return [...terms(b)].filter(t=>left.has(t)).length;
}

function questions(facts,market,unknowns){
  const mechanisms=facts.filter(f=>f.kind==='operation');
  const structures=facts.filter(f=>f.kind==='structure');
  const basis=mechanisms[0]??structures[0];
  if(!basis)return [];
  const rows=[];
  function add(f,kind,question,why,verify,ref){
    rows.push({id:kind+'-'+rows.length,kind,status:'hypothesis',claim:claimFor[f.kind],fact:f.fact,
      refs:ref?[ref.id]:[],question,why,verify});
  }
  const audience=market?.audience||'使用者';
  for(const key of ['objection','alternative']){
    const sources=(market?.sources||[]).filter(s=>s.topic===key&&s.url);
    const text=market?.[key]||sources[0]?.observation;
    if(!text)continue;
    const first=sources.filter(s=>sharedWords(text,s.observation))
      .sort((a,b)=>sharedWords(text,b.observation)-sharedWords(text,a.observation))[0];
    const f=[...mechanisms,...structures].sort((a,b)=>sharedWords(text,b.text)-sharedWords(text,a.text))[0];
    const object=key==='objection';
    add(f,key,object?audience+'顾虑「'+text+'」，只看「'+f.text+'」能消除哪部分疑问？':
      audience+'已有「'+text+'」时，为什么还会考虑「'+f.text+'」？',
      object?'让观众在下单前自行识别适用条件':'找到现有做法中值得改变的一步，交代生活代价',
      object?'展示能直接看见的判断依据，单独列出尚不能回答的条件':'不假设旧办法无效。声称优于旧办法需同条件对照',first);
  }
  for(const f of mechanisms){
    add(f,'operation',audience+'在什么时刻会需要「'+f.text+'」？',
      '找出被打断的任务，以及这个动作结束后能继续的下一步',
      '同框交代动作起点和产品造成的变化，移开辅助工具后再判断收益');
  }
  for(const f of structures){
    add(f,'structure','看见「'+f.text+'」，'+audience+'能排除哪种买错的风险？',
      '找到实际选购分歧，只有外观辨认时不暗示使用结果',
      '对照本品可辨认细节，不能从外观推出尺寸适配、强度或持续表现');
  }
  for(const f of facts.filter(x=>x.kind==='limit')){
    add(basis,'limit','已知边界「'+f.text+'」，哪些使用条件应当排除？',
      '帮助购买者识别不适用的情境','先核对边界与当前动作的对应关系，超出范围不得作为卖点');
  }
  for(const text of unknowns){
    add(basis,'unknown','「'+text+'」尚未核实，购买判断能否只靠「'+basis.text+'」成立？',
      '区分用户必须知道的条件和可省略的性能承诺',
      '依赖未知条件才成立的方向另作验证，不可把未知量写成优点');
  }
  return rows;
}

// Motion experience concerns production risk only. It must never raise
// commercial scores or establish a product capability.
function motion(experience){
  return (experience?.rows||[]).filter(x=>x.total>=5&&x.failures>=0&&x.failures<=x.total)
    .sort((a,b)=>b.failures/b.total-a.failures/a.total).slice(0,8)
    .map(({signature,total,failures})=>({model:experience.model,signature,total,failures,
      check:failures/total>=0.3?'同模型同动作先简化拍法，保留关键因果':'只在动作和模型一致时参考，不代替实物验证'}));
}

export function productInsight(director,market){
  const facts=(director?.facts||[]).map(({kind,text,role,asset,range},fact)=>
    ({fact,kind,text,asset,role,...(range?{range:[...range]}:{})}));
  const unknowns=[...(director?.unknowns||[])];
  const limits=facts.filter(f=>f.kind==='limit').map(f=>f.text);
  const gaps=[];
  if(!facts.some(f=>f.kind==='operation'))gaps.push('缺本品操作依据，先核对实际用法，再考虑使用演示');
  if(!director?.uses?.length)gaps.push('未记录具体使用任务，以下自动提问需核对消费者动机');
  const uses=readUses(director?.uses,facts,market).map((u,use)=>({
    ...u,refs:[...u.refs],id:'use-'+use,use,kind:'use',status:'hypothesis',claim:claimFor[facts[u.fact].kind],
    question:'当「'+u.trigger+'」遇到「'+u.obstacle+'」，产品介入后能否「'+u.next+'」？',
    why:u.objection,verify:(facts[u.fact].kind==='structure'&&u.operation&&u.operation!=='display'?
      '仅有外观依据，功能设想需另找操作依据或先验证。':'')+'核对下一步能否发生，排除「'+u.counterexample+'」'
  }));
  const footage=observed(facts,director?.inventory||[]);
  if(!footage.length)gaps.push('缺可定位的同条件本品结果，实际功效另行核验');
  const opportunities=[...uses,...footage,...obstacles(facts,director?.inventory||[]),...questions(facts,market,unknowns)];
  return {facts,limits,unknowns,gaps,opportunities,experience:motion(director?.experience)};
}
