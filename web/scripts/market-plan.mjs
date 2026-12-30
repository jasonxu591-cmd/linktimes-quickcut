// Research is collected by the connected agent. Never fetch arbitrary project URLs.
function need(ok,message){
  if(!ok)throw Object.assign(Error(message),{status:400});
}
function field(v,label){
  need(typeof v==='string'&&v.trim().length>=1&&v.length<=500&&!/[\r\n\0]/.test(v),'请核对'+label);
  return v.trim();
}
export function researchTask(brief,market){
  return {status:market?.status||'待调研',brief,
    searches:['当地语言 + 商品通用名 + 替代方法','当地电商同类产品 + 低分评价 + 使用限制','目标平台 + 当地语言 + 使用场合 + 开场'],
    questions:['当地用户在什么场合使用替代方案？','当地同类产品差评与购买顾虑是什么？','哪些开场和本地用词值得测试？'],
    instructions:'先按 docs/创作技能.md 的市场策划协议检索当地来源，在 ideas 附 market 和各候选 strategy。无法检索时标为假设。市场信息不能证明本品功效。'};
}
export function marketPlan(input,assets){
  if(!input)return;
  const {country,language,audience,alternative,objection,expression,sources=[]}=input;
  need(Array.isArray(sources)&&sources.length<=20,'请核对市场来源');
  const seen=new Set();
  const evidence=sources.map(s=>{
    const id=field(s.id,'来源编号');
    need(!seen.has(id),'市场来源编号重复');
    seen.add(id);
    const observation=field(s.observation,'当地观察');
    if(s.asset){
      const a=assets.find(a=>a.id===s.asset&&a.role==='风格参考'&&a.kind==='video');
      const [start,end]=Array.isArray(s.range)?s.range:[];
      need(a&&Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&start<end&&end<=a.duration,'请定位真实参考片区间');
      return {id,observation,asset:a.id,range:[start,end]};
    }
    const url=URL.parse(s.url);
    need(url&&['https:','http:'].includes(url.protocol)&&!url.username&&!url.password,'需要可回查的市场来源网页');
    need(s.country===country&&/^\d{4}-\d\d-\d\d$/.test(s.date)&&Number.isFinite(Date.parse(s.date))&&
      new Date(s.date).toISOString().slice(0,10)===s.date&&Date.parse(s.date)<=Date.now(),'请核对市场和查阅日期');
    if(s.topic)need(['alternative','objection','language','opening'].includes(s.topic),'请核对调研主题');
    return {id,observation,...(s.topic?{topic:s.topic}:{}),url:url.href,date:s.date,title:field(s.title,'网页标题')};
  });
  const domains=new Set(evidence.filter(e=>e.url).map(e=>new URL(e.url).hostname.replace(/^www\./,'')));
  return {country:field(country,'国家'),language:field(language,'语言'),audience:field(audience,'目标人群'),
    alternative:field(alternative,'当地替代方式'),objection:field(objection,'购买顾虑'),expression:field(expression,'本地表达'),
    status:domains.size>=2?'多站记录':domains.size?'单站线索':evidence.length?'仅参考片':'待验证假设',
    sources:evidence};
}
export function strategy(raw,d,market,place){
  if(!d&&!raw)return;
  const s=raw||{};
  if(!d)need(s.hypothesis&&s.proof&&s.variable,'请明确测试假设、变量和证明画面');
  const refs=s.refs??[];
  need(Array.isArray(refs)&&refs.every(id=>market?.sources.some(x=>x.id===id)),'测试方向引用了不存在的市场来源');
  const metric=s.metric??(d?.operation==='fit'?'商品点击':'前三秒留存');
  need(['前三秒留存','完播','商品点击','转化'].includes(metric),'请明确单一观察指标');
  return {audience:field(s.audience??market?.audience??place?.person??'目标使用者','受众'),
    variable:field(s.variable??d?.pain,'测试变量'),metric,
    hypothesis:field(s.hypothesis??('展示'+d?.pain+'与'+d?.benefit+'，观察'+metric),'商业假设'),
    proof:field(s.proof??d?.destination,'验证画面'),refs:[...new Set(refs)],
    status:refs.length?(refs.some(id=>market.sources.find(x=>x.id===id)?.url)?'网页线索':'参考片线索'):'待验证假设'};
}
