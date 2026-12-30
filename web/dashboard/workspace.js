import { player } from './player.js';
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search),
  id = params.get('id'),
  version = params.get('version') || '';
const api = '/api/workspace?' + new URLSearchParams({ id, version });
const story = '/api/story?id=' + encodeURIComponent(id);
const studio = '/api/projects/' + encodeURIComponent(id);
const tab = crypto.randomUUID(),
  key = 'quickcut:' + id + ':' + version;
const routes = {
  auto: '自动判断',
  recording: '口播 / 录屏',
  montage: '素材混剪',
  script: '文案成片',
  creative: 'AI 创作',
};
const pages = ['assets', 'ideas', 'shots', 'preview'];
let data,
  plan,
  w,
  page,
  preview,
  selection,
  pinned,
  seq = 0,
  working = false,
  stale = false,
  uploadMode = '',
  multi = false;
let expires;
let chosen = [],
  lastEvent = Date.now(),
  posting = Promise.resolve(),
  role = '待分类';
const escape = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const btn = (cmd, label, cls = 'outline') =>
  '<button data-cmd="' + cmd + '" class="' + cls + '">' + escape(label) + '</button>';
const media = (a) => story + '&action=media&file=' + encodeURIComponent(a.id);
const asset = (id) => plan.assets.find((a) => a.id === id);
const frame = (s) => asset(s.asset || s.frame || s.keyframes?.[0]?.id);
const option = (v, label, sel) =>
  '<option value="' + escape(v) + '" ' + (v === sel ? 'selected' : '') + '>' + escape(label) + '</option>';
const shotName = (i) => '镜 ' + String(i + 1).padStart(2, '0');
const editor = () =>
  '<a class="outline" href="/story?id=' +
  encodeURIComponent(id) +
  (version ? '&version=' + encodeURIComponent(version) : '') +
  '">' +
  (plan.design ? '剧本通读' : '详细编辑') +
  '</a>';
const notice = (text, reload = false) => {
  $('notice').hidden = !text;
  $('notice').textContent = text;
  if (reload) $('notice').insertAdjacentHTML('beforeend', btn('refresh', '查看新版', ''));
};
async function request(url, body) {
  const res = await fetch(
    url,
    body === undefined
      ? {}
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  );
  const result = await res.json();
  if (!res.ok) throw Error(result.error || '操作失败');
  return result;
}
function select(value, label) {
  if (pinned || stale) return;
  selection = { ...value, page, label };
  publish();
}
function publish() {
  clearTimeout(expires);
  const current = pinned || selection;
  if (current)
    expires = setTimeout(
      () => {
        selection = pinned = null;
        publish();
        notice('引用已过期，请重新选择。');
      },
      pinned ? 3600000 : 600000,
    );
  const focused = current && current.kind !== 'project';
  $('reference').className = focused ? 'chosen' : '';
  $('reference').textContent = focused
    ? (pinned ? '已固定 · ' : '') + current.label
    : '选中内容后，在 Agent 对话中说出修改意见';
  $('pin').hidden = $('clear').hidden = !focused;
  $('pin').textContent = pinned ? '解除固定' : '固定引用';
  const payload = { ...(current || { page, kind: 'none' }), tab, seq: ++seq, pinned: !!pinned };
  const url = api + '&action=context&token=' + data.token;
  posting = posting
    .then(() => request(url, payload))
    .catch((err) => {
      if (seq === payload.seq) {
        $('reference').textContent = '引用未同步';
        notice(err.message, true);
      }
    });
}
function picture(a, large = false, offset = 0) {
  if (!a) return '<span>待补画面</span>';
  if (a.pendingRun || data.production?.hidden?.includes(a.id)) return '<span>内部核验中 · 暂不展示</span>';
  const src = escape(media(a));
  if (a.kind === 'image') return '<img loading="lazy" alt="' + escape(a.name) + '" src="' + src + '">';
  if (a.kind === 'audio' && !large) return '音频';
  return (
    '<' +
    a.kind +
    ' ' +
    (large ? 'controls' : 'muted') +
    ' playsinline preload="metadata" src="' +
    src +
    '#t=' +
    (offset || 0.01) +
    '"></' +
    a.kind +
    '>'
  );
}
function dialog(html) {
  $('content').innerHTML = html;
  if (!$('panel').open) $('panel').showModal();
}
$('panel').onclose = () => $('content').replaceChildren();
function heading(title, tools = '') {
  return '<div class="split"><h1>' + escape(title) + '</h1><div class="tools">' + tools + '</div></div>';
}
function assets() {
  $('actions').innerHTML = btn('ideas', '查看方案', 'main');
  return (
    heading('项目素材', btn('brief', '创作需求') + btn('upload', '＋ 添加素材', 'main')) +
    '<p class="note">' +
    escape((w.brief ?? data.config.brief) || '在对话中补充制作要求，或编辑创作需求。') +
    '</p>' +
    '<div id="drop"><svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"><path d="M12 16V3m-6 6 6-6 6 6M3 15v5h18v-5"/></svg><b>拖入图片、视频或配音</b><p class="note">参考资料不会自动剪入成片。素材保存在本机。</p>导入用途 <select id="role">' +
    data.roles.map((r) => option(r, r, role)).join('') +
    '</select></div>' +
    '<div class="grid">' +
    plan.assets
      .map(
        (a, i) =>
          '<article class="item">' +
          btnMedia('asset:' + i, picture(a), a.name, a.duration ? a.duration.toFixed(1) + ' 秒' : '图片') +
          '<select aria-label="素材用途" data-role="' +
          i +
          '">' +
          data.roles.map((r) => option(r, r, a.role || (a.kind === 'audio' ? '配音' : '可剪素材'))).join('') +
          '</select></article>',
      )
      .join('') +
    '</div>'
  );
}
function btnMedia(cmd, visual, title, line) {
  return (
    '<button data-cmd="' +
    cmd +
    '"><div class="visual">' +
    visual +
    '</div><span class="desc"><strong>' +
    escape(title) +
    '</strong><small>' +
    escape(line) +
    '</small></span></button>'
  );
}
function missingMotion(idea){
  return idea.assessment?.insight?.watch?.scope==='local'&&!idea.script?.scene?.motion;
}
function scriptPanel(script,r,index){
  if(!script)return '';
  const result=r?.results?.[index];
  const status=({pending:'待独立评审',revise:'退回修订',pass:'已通过',stopped:'两轮修订后暂停'})[r?.state]||'待评审';
  const d=script.demo;
  const summary=result?[result.readings?'裁决 '+result.decisionScore+' 分（原分 '+result.readings.join(' / ')+'）':result.score+' 分',result.passed?'通过':result.reasons.join('、'),result.resolution,result.overlap&&('与 '+result.overlap.withId+' 重合 · '+result.overlap.segments.map(k=>({opening:'开场',action:'动作',ending:'收尾'})[k]).join('、')),result.evidence,result.countercheck,result.challenge?.skip,result.challenge?.bypass,result.challenge?.visual,result.route!==result.resolution&&result.route,result.passed?'':result.fix]:[];
  return '<br><small>'+[status+' · '+script.reason,'开头 · '+script.opening,
    ...(script.scene?['使用条件 · '+script.scene.condition,'可见基准 · '+script.scene.baseline,'现场核验 · '+script.scene.check,'替代方案 · '+script.scene.fallback,result?.baselineCheck,result?.failureTest]:[]),
    ...(script.trial?['试验条件 · '+script.trial.condition,'适用范围 · '+script.trial.decision.limit]:[]),
    ...(script.scene?.motion?['接触 · '+script.scene.motion.contact,'直接改变 · '+script.scene.motion.change,'去向 · '+script.scene.motion.trace,script.scene.motion.basis&&('动作依据 · '+script.scene.motion.basis)]:[]),
    ...(d?['演示对象 · '+d.target,'购买理由 · '+d.benefit,'作用结果 · '+d.destination,'淘汰条件 · '+d.counterexample,'依据 · '+d.basis,result?.outcomeEvidence]:[]),
    [script.before,script.action,script.after].join(' → '),'验收 · '+script.test,
    '节奏 · '+script.pace,'结尾 · '+script.cta,'边界 · '+script.limit,'声音 · '+(script.line||script.sound),...summary].filter(Boolean).map(escape).join('<br>')+'</small>';
}
function creativePlanning({insight,directing,effects}){
  const lines=rows=>rows.filter(Boolean).map(escape).join('<br>');
  const tasks=insight.opportunities;
  const method={reuse:'核对库存片段',still:'静帧辨认',motion:'连续动作示意',split:'拆分铺垫和收尾',request:'核对实拍缺口',verify:'待验证'};
  const details=(label,content,open=false)=>'<details'+(open?' open':'')+'><summary>'+escape(label)+'</summary>'+content+'</details>';
  const product=details('购买问题 · '+tasks.length+' 条线索',
    '<p>'+lines([...insight.limits,...insight.unknowns.map(x=>'待确认 · '+x),...insight.gaps])+'</p>'+
    tasks.map(o=>'<p><strong>'+escape(o.status==='observed'?'原片观察':'待验证设想')+'</strong>　'+
      lines([o.question,'依据 · '+insight.facts[o.fact].text,o.why,o.verify])+'</p>').join(''));
  const board=details('导演构思 · '+directing.assignments.length+' 个切入点',
    directing.assignments.map((a,i)=>'<p><strong>'+escape((i+1)+'　'+a.question)+'</strong><br>'+
      lines([a.opening,a.story?.action||a.action,a.payoff,a.effect?.amplify,a.reference?.adapt])+'</p>').join(''),!!w.discovery);
  const results=effects.map(e=>{
    const b=e.beats;
    const title=w.ideas?.[e.index]?.title||e.id||'方案';
    return details(title+' · '+method[e.method],'<p>'+lines([b.benefit,
      [b.before,b.action,b.after].filter(Boolean).join(' → '),b.trace,
      b.beforeFinish&&'辅助前 · '+b.beforeFinish,b.finish&&'收尾 · '+b.finish,
      '拍法 · '+e.amplify,'排除 · '+e.alternatives.join('、'),e.boundary,
      ...e.gaps,e.risk?.mitigation])+'</p>');
  }).join('');
  return product+board+(results?details('效果设计与素材选择 · '+effects.length+' 条',results):'');
}
function planningPanel(p){
  if(!p)return '';
  const blocks=[];
  if(p.creative&&page==='ideas')blocks.push(creativePlanning(p.creative));
  const c=p.campaign;
  if(c){
    blocks.push('<h3>投放组合 · '+c.total+' 条提案</h3><p>'+escape((c.distribution||[]).map(x=>x.label+' × '+x.count).join(' / ')+' · '+c.motives.join(' / ')+' · '+c.metrics.join(' / '))+
      '<br>效果方向 '+c.proof+' 条，已有候选实拍 '+c.available+' 条</p>'+
      c.warnings.map(x=>'<p>'+escape(x)+'</p>').join('')+
      (c.next.length?'<p>可先核对 · '+escape(c.next.map(x=>x.title+'（'+x.method+'）').join('、'))+'</p>':'')+
      (c.backup?.length?'<p>无需等补拍的备选 · '+escape(c.backup.map(x=>x.title).join('、'))+'</p>':'')+
      (c.supplement?'<p>已补实拍，详见分镜审核</p>':'')+
      c.requests.map(x=>'<details><summary>补拍优先级 '+x.priority+' · '+escape(x.target+' · '+x.condition)+'</summary><p>'+
        escape([x.place,x.baseline,x.action,...x.checks,'排除 '+x.avoidances.join('、'),'备选 '+x.fallback].join(' → '))+
        '</p><button data-page="assets">补充资料</button></details>').join(''));
  }
  const director=w.discovery?.director||data.plan.workspace?.director;
  if(director)blocks.push('<details><summary>导演依据 · '+director.facts.length+' 条产品事实 · '+director.beats.length+' 段参考</summary>'+
    director.research.findings.map(x=>'<p>'+escape(({alternative:'替代方法',objection:'购买顾虑',language:'本地用语',opening:'开场表现'})[x.topic]+' · '+x.status+' '+x.ids.join('、'))+'</p>').join('')+
    director.facts.map(f=>'<p>'+escape(({structure:'结构',operation:'用法',limit:'边界',result:'实测'})[f.kind]+' · '+f.text+'（'+f.role+'）')+'</p>').join('')+
    [...director.unknowns,director.gap].filter(Boolean).map(x=>'<p>待核实 · '+escape(x)+'</p>').join('')+
    director.beats.map(r=>'<p>'+escape([data.plan.assets.find(a=>a.id===r.video)?.name,r.range.join('–')+' 秒',r.visual,r.sound,r.why,'本片采用 '+r.adapt].join(' · '))+'</p>').join('')+'</details>');
  if(data.flow&&!data.finalReview?.fix)blocks.push('<p><strong>当前步骤 · '+escape(data.flow.label)+'</strong>　'+escape(data.flow.owner)+' · 市场依据 '+escape(data.flow.market)+'</p>');
  if(data.finalReview?.status==='fail')blocks.push('<p>成片待修正 · '+escape(data.finalReview.fix)+'</p>');
  for(const group of data.feedback||[])blocks.push('<details><summary>同款投放反馈 · '+escFeedback(group.ranked[0])+'</summary>'+escape(group.metric+' · '+group.hypothesis)+group.ranked.map(r=>'<p>'+escape(r.opening||r.id)+' · 目标指标 '+(r.rate==null?'暂无数据':(100*r.rate).toFixed(2)+'%')+' · 曝光 '+r.views+' · 点击率 '+(100*r.ctr).toFixed(2)+'% · 每千次曝光订单 '+(1000*r.orderRate).toFixed(2)+'</p>').join('')+'</details>');
  function escFeedback(r){return escape([r.market,r.source,r.cohort,r.days+' 天'].join(' · '))}
  if(p.pending)blocks.push('<p>已入围 '+p.pending.items.length+' 条，等待补全脚本</p>');
  for(const x of p.needs||[])blocks.push('<p><strong>需要协助 · '+escape(x.question)+'</strong><br>'+
    [x.reason,'可补充 '+x.minimum,'其他做法 '+x.alternative].map(escape).join('<br>')+
    '<br><button data-page="assets">查看或补充资料</button> <button data-defer="'+escape(x.id)+'">暂时跳过</button></p>');
  for(const x of p.repairs||[])blocks.push('<p>需纠错 · '+[x.route,x.cause,x.fix].filter(Boolean).map(escape).join(' · ')+'</p>');
  if(p.notes?.length)blocks.push('<details><summary>相同外观图的历史记录 · 仅作复核线索</summary>'+
    p.notes.map(n=>'<h3>'+escape(n.project)+'</h3>'+n.observations.map(o=>'<p>'+
      [o.condition,o.source,o.reason,o.limit].filter(Boolean).map(escape).join(' · ')+'</p>').join('')).join('')+'</details>');
  return blocks.length?'<section class="sheet">'+blocks.join('')+'</section>':'';
}
function feasibilityPanel(f){
  if(!f?.tests?.length)return '';
  const labels={pending:'待试验',hold:'待补依据',limited:'限原用途',verified:'已有证据',rejected:'未通过'};
  const rows=f.tests.map(t=>{
    const detail=['依据 · '+t.logic,'条件 · '+t.condition,'验证 · '+t.method,'通过 · '+t.success,
      '失败 · '+t.failure,t.decision?.reason,t.decision?.observation,t.decision?.limit];
    return '<details><summary>'+escape(labels[t.state]+' · '+t.title)+'</summary><p>'+
      detail.filter(Boolean).map(escape).join('<br>')+'</p></details>';
  });
  return '<div class="sheet"><h2>可行性试验</h2><p>本轮目标 '+Number(f.count)+' 条，当前入围 '+
    Number(f.indices.length)+' 条。试验结论仍需脚本评审。</p>'+rows.join('')+'</div>';
}
function marketPanel(m){
  if(!m)return '';
  return '<details class="sheet" open><summary>'+escape(m.country+' · '+m.language+' · '+m.status)+'</summary><p>'+
    [m.audience,'常用替代方式 · '+m.alternative,'顾虑 · '+m.objection,'当地表达 · '+m.expression].map(escape).join('<br>')+
    '</p>'+m.sources.map(s=>'<p>'+escape(s.id+' · '+s.observation)+'<br><small>'+
    escape(s.url?s.title+' · '+s.date+' · '+s.url:'参考片 '+s.range.join('–')+' 秒')+'</small></p>').join('')+'</details>';
}
function editPanel(c){
  const d=c.editing;
  if(!d)return '';
  return '<details><summary>台词、素材与剪点</summary><small>'+[
    d.line?d.cue.join('–')+' 秒 · '+d.line:'留白或操作原声',d.anchor,d.cut,c.beat?.matched,
    c.beat?.reference?.adapt,c.beat?.selection?.reason,d.warning].filter(Boolean).map(escape).join('<br>')+'</small></details>';
}
function audiencePanel(a){
  const insight=a?.insight;
  if(!insight)return '';
  const labels={tension:'生活需求',intent:'购买动机',switch:'替代动机',fit:'产品关联',proof:'证明力度',stop:'首秒停留',stay:'继续观看',reward:'结尾兑现',share:'分享价值'};
  return '<details><summary>消费者判断与视觉差异</summary><small>'+[
    ...(a.path?['购买理由 · '+a.path.reason,'待证卖点 · '+a.path.claim,'否决条件 · '+a.path.reject]:[]),'使用时刻 · '+insight.life,'不买理由 · '+insight.objection,'划走风险 · '+insight.swipe,
    '静音画面 · '+a.creative.frames.join(' → '),
    ...Object.entries(insight.grades).map(([k,[n,reason]])=>labels[k]+' '+n+'/4 · '+reason),
    insight.source?'市场观察 · '+insight.source.quote+' · '+insight.source.why:'尚无直接市场依据'
  ].map(escape).join('<br>')+'</small></details>';
}
function ideas() {
  const ideas = w.ideas || [];
  $('actions').innerHTML =
    (w.discovery||w.audiencePending||data.creativeBrief?.director?.phase==='discover'?'':btn('ideaForm', '填写方案')) + (data.approved.idea ? btn('shots', '查看分镜', 'main') : '');
  return (
    heading('创意方案', btn('brief', '创作需求')) +
    '<p>' +
    escape(w.brief ?? data.config.brief) +
    '</p>' +
    marketPanel(w.discovery?.market||w.market) + feasibilityPanel(w.feasibility) +
    (w.scouting?.reserve?.length?'<details class="sheet"><summary>待拍储备 · '+w.scouting.reserve.length+' 条，不计入主稿</summary>'+
      w.scouting.reserve.map(x=>'<p>'+escape([x.candidateId,x.script.demo.target,x.assessment.value.score+' 分',x.assessment.path.reason,
        '待验证 '+x.assessment.path.claim,'需要 '+x.script.scene.condition+' · '+x.script.scene.check,
        '否决 '+x.assessment.path.reject].join(' · '))+'</p>').join('')+'</details>':'')+
    (w.scouting?'<details class="sheet"><summary>商业筛选 · 第 '+w.scouting.round+' 轮 · 保留 '+w.scouting.retained+'/'+w.scouting.target+
      ' · '+escape(({search:'正在寻找新方向',evaluating:'待评估',review:'待整组审核',complete:'已通过脚本审核',paused:'连续无进展，已暂停'})[w.scouting.state])+'</summary>'+
      w.scouting.history.map(x=>'<p>'+escape(['第 '+x.round+' 轮',x.pain,x.score+' 分',
        x.repairOf&&('修复 '+x.repairOf+' → '+x.id+'，商业分变化 '+x.scoreDelta),
        x.watch?.retention&&((x.watch.retention.kept?'保留购买理由':'原动机丢失')+' · '+x.watch.retention.why),
        x.watch?.proofRead?.observation,x.watch?.proofRead?.nextStep,x.reasons.join('、')||x.selection||'商业初筛保留',...(x.revisions||[]).map(v=>'修订复评 '+v.before+' → '+v.score+' 分，'+v.reason),x.objection].filter(Boolean).join(' · '))+'</p>').join('')+'</details>':'')+
    (w.editorial?.disputes?'<p>'+escape('同稿分歧 · '+w.editorial.disputes.map(x=>x.id+' '+[x.prior,x.current].filter(Number.isFinite).join(' / ')).join('，')+(w.editorial.state==='pending'?' · 待独立复核':' · 已复核'))+'</p>':'')+
    (w.audiencePending?'<p>待独立评估 '+w.audiencePending.count+' 条候选的购买动机、传播价值和画面差异</p>':'') +
    (w.demoSelection?'<details class="sheet"><summary>初筛记录 · '+w.demoSelection.length+' 个候选</summary>'+w.demoSelection.map(x=>'<p>'+escape([x.title,x.place,x.score==null?(x.assessment?.insight?'商业评分 '+x.assessment.value.score+' · 未入围':'资格未通过'):(x.assessment?.value?'商业评分 ':'')+x.score+' 分',x.selectionReason,x.rank?.join('/'),x.limited?'仅限已核实条件':'',...(x.deductions||[]).map(([reason,n])=>reason+' −'+n),...(x.assessment?.reasons||[]),x.reasons.join('、')||'初选入围'].join(' · '))+'</p>'+audiencePanel(x.assessment)).join('')+'</details>':'')+
    (w.analysis
      ? '<div class="sheet"><h2>参考拆解与素材缺口</h2><p>' + escape(w.analysis) + '</p></div>'
      : '') +
    (ideas.length
      ? ideas
          .map(
            (idea, i) =>
              '<button class="choice ' +
              (w.selected === i ? 'active' : '') +
              '" data-cmd="idea:' +
              i +
              '"' + (idea.script && (w.ideaVerdict?.state!=='pass'||missingMotion(idea))?' disabled':'') + '><strong>' +
              String.fromCharCode(65 + i) +
              '　' +
              escape(idea.title) +
              (w.selected === i ? '　✓ 已选' : '') +
              '</strong><p>' +
              escape(idea.detail) + (idea.assessment?.value?'<br><strong>'+escape(['商业评分 '+idea.assessment.value.score,idea.assessment.value.label,idea.assessment.value.confidence].join(' · '))+'</strong><br><small>'+
                escape(Object.entries(idea.assessment.value.dimensions).map(([k,v])=>k+' '+v).join(' / '))+'<br>'+
                escape([idea.assessment.real?'效果实拍':'AI 难度 '+idea.assessment.risk.level,...idea.assessment.risk.factors,idea.assessment.method].join(' · ')) + (idea.assessment.creative?'<br>'+escape(['吸引力 '+idea.assessment.creative.score+'/4',idea.assessment.creative.form,...idea.assessment.creative.gaps,...idea.assessment.value.gaps].join(' · ')):'')+'</small>':'') + (idea.assessment?'<br><strong>'+escape(w.selected===i&&w.extraProof?.length&&w.editorial?.phase==='draft'?'已补实拍，见分镜评审':missingMotion(idea)?'局部变化缺动作依据，待单稿复评':idea.assessment.status)+'</strong><br><small>'+escape(w.selected===i&&w.extraProof?.length?'':idea.assessment.reasons.join(' · '))+'</small>':'') + (idea.strategy?'<br><small>'+escape([idea.strategy.status,idea.strategy.audience,idea.strategy.hypothesis,'观察 '+idea.strategy.metric,'依据 '+idea.strategy.refs.join('、')].join(' · '))+'</small>':'') + scriptPanel(idea.script,w.ideaVerdict,i) +
              (idea.need?'<br><small>使用情境 · '+escape(idea.need.situation)+'<br>需求 · '+escape(idea.need.obstacle)+'<br>解决方式 · '+escape(idea.need.mechanism)+'<br>可见结果 · '+escape(idea.need.proof)+'<br>依据 · '+escape(idea.need.basis)+'</small>':'')+
              (idea.locations||[]).map(s=>'<br><small>'+escape(s.place+' · '+s.trigger+' · '+s.camera)+'</small>').join('') +
              '</p></button>',
          )
          .join('')
      : '<div class="sheet empty"><svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"><path d="M9 17h6m-5 4h4M8 14a7 7 0 1 1 8 0"/></svg><h2>'+(w.discovery?'待设计首轮脚本':w.audiencePending?'正在独立评估候选':w.feasibility?'暂无入围方案':'还没有创意方案')+'</h2><p>保存后的创意方案会在这里显示，选定方向后再设计分镜。</p></div>')
  );
}
function referenceNotes(study,review) {
  const t=study?.transfer, comparison=review?.originality;
  const notes=t?[
    ['使用原理',t.principle],['拍摄方法',t.technique],['本次独立设计',t.design],
    ['不沿用的参考细节',t.exclude.join('、')||t.reason]
  ]:[];
  if (comparison) notes.push(['参考对照',[comparison.setting,comparison.composition,comparison.props].map(x=>x.evidence).join(' · ')]);
  return notes.map(([title,value])=>'<h4>'+escape(title)+'</h4><p>'+escape(value)+'</p>').join('');
}
function shotPrompts(row) {
  if (!row?.draft) return '';
  const d=row.draft;
  const ref=row.study?.handling, h=row.handling;
  const step=data.scene?.shots?.[row.index];
  const audit=stage=>{
    const check=step?.[stage], a=check?.last?.handling;
    if (a) return [check.status==='stale'?'旧记录，待复核':'',a.evidence,a.motion,a.times?.join(' / ')].filter(Boolean).join(' · ');
  };
  const names=ids=>ids.map(id=>plan.assets.find(a=>a.id===id)?.name||'素材已移除').join('、');
  const basis=s=>s && [names([s.video])+' · '+s.range.join('–')+' 秒',s.setting,s.camera,s.light,s.composition,s.adapt].join('\n');
  const scope=row.sourceIndex>=0?'复用现有素材，不上传新参考图':
    ((row.phase==='video'?'本镜首帧':'可选产品外观图')+' · '+(names(row.allowedImages)||'暂无'));

  const section=(name,value)=>value?'<h4>'+escape(name)+'</h4><p>'+escape(value)+'</p>':'';
  return '<details class="shot-prompts" data-prompt="'+escape(row.uid)+'"><summary>'+
    (d.reuse?'查看提示词与复用方式':'查看提示词')+'</summary>'+
    referenceNotes(row.study,step?.image?.last)+
    section('观众需要看懂',row.viewerGoal)+
    (row.beat?.effect ? section('动作前后',[row.beat.effect.before,row.beat.effect.during,row.beat.effect.after].join(' → '))+
      section('作用范围与依据',[row.beat.effect.limit,row.beat.effect.basis,row.beat.effect.style==='emphasized'?'可强化视觉反差':'自然效果'].join(' · ')):'')+
    section('拍法与切点',row.beat?.direction && [row.beat.direction.shot,row.beat.direction.composition,row.beat.direction.focus,row.beat.direction.risk,row.beat.direction.cut].filter(Boolean).join(' · '))+
    section('效果核验',row.beat?.proofFocus && [row.beat.proofFocus.benefit,row.beat.proofFocus.trace,...row.beat.proofFocus.alternatives,row.beat.proofFocus.boundary].join(' · '))+
    section('可见证据',row.beat?.evidence)+section('素材匹配依据',row.beat?.matched)+
    section('独立切镜原因',row.beat?.cutReason)+section('连续动作安排',row.sequence)+
    section('参考片里的动作',ref && [ref.contact,ref.movement,ref.finish].join(' → '))+
    section('选材判断',row.route?.reason)+
    section('本镜怎么操作',h?[h.contact,h.force,h.change,h.finish,h.basis].filter(Boolean).join(' · '):'待补充握持或支撑依据')+
    section('素材动作复核',audit('image'))+section('成片动作复核',audit('film'))+
    section('画面继承',row.inherited?'直接使用已审核的试帧原图':row.reference?'同场景对照 · '+names([row.reference]):'')+
    section('生成输入',row.inherited && row.phase==='image'?'已复用原图，无需生成':scope)+
    section('参考视频 · 仅本地分析',basis(row.study)||(row.needsStudy?'待提取场景与拍摄依据，暂不生成':''))+
    section('仅用于理解产品，不上传',names(plan.assets.filter(a=>a.role==='使用说明').map(a=>a.id)))+
    row.sent.map((r,i)=>section('已提交 · '+(r.phase==='image'?'关键帧':'视频')+' · 第 '+(i+1)+' 次',r.prompt)+
      section('实际提交的图片',r.inputs ? names(r.inputs.ids)||'无' : '旧回执未记录')+section('提交的限制词',r.negative)+section('本次修正',r.fix)).reverse().join('')+
    section('复用安排',d.reuse)+section('来源镜头 · 关键帧草稿',d.source?.image)+section('来源镜头 · 视频草稿',d.source?.video)+section('关键帧草稿',d.image)+section('动态视频草稿',d.video)+
    section('避免出现',d.avoid||d.source?.avoid)+'</details>';
}
function productionBar(p) {
  if (!p) return '';
  const title=p.phase==='image'?'画面准备':'视频制作';
  const joined=p.rows.filter(r=>r.status==='joined').length;
  const total=p.rows.length-joined;
  const controls=data.approved.script?btn(p.paused?'resumeRun':'pauseRun',p.paused?'继续制作':'暂停后续镜头'):'';
  return '<section class="run-bar" aria-live="polite"><div><strong>'+title+' · '+p.passed+'/'+total+(joined?' · '+joined+' 镜待连续取段':'')+
    ' 已通过</strong><progress max="'+total+'" value="'+p.passed+'"></progress></div><span>'+
    escape(p.summary)+'</span>'+controls+'</section>';
}
function patchProgress(row) {
  const names={scene:'场景',action:'动作',product:'产品',contact:'接触关系'};
  const kept=row.retain?.map(k=>names[k]).join('、');
  const patch=row.patch;
  const rolled=patch && ['repair','fail'].includes(row.status) && row.base===patch.base;
  return (kept?'<span>保留 '+escape(kept)+' · 待局部修订</span>':'')+
    (patch?'<span>'+escape(names[patch.target])+'局部修订 · 保护区 '+patch.protectedPixels+' 像素已校验'+(rolled?' · 已回退到修订底图':'')+'</span>':'');
}
function productionBadge(r) {
  if (!r) return '';
  const count=r.attempt>1?' · 第 '+r.attempt+' 次':'';
  const fix=['failed','repair','blocked'].includes(r.status)?r.fix:'';
  return '<div class="run-badge" data-status="'+escape(r.status)+'"><b>'+escape(r.label+count)+'</b>'+
    (r.method?'<span>'+escape(r.method)+'</span>':'')+
    patchProgress(r)+(r.purpose?'<span>'+escape(r.purpose)+'</span>':'')+(fix?'<span>'+escape(fix)+'</span>':'')+'</div>';
}
function trialBadge(i) {
  const t=data.production?.trial;
  if (!t || i!==0) return '';
  const state={reserved:'预留中',running:'生成中',pending:'内部审核中',unknown:'待补证据',fail:'纠错中',pass:'审核通过',failed:'提交失败'};
  return '<div class="run-badge trial"><b>独立试帧 · '+escape(state[t.status]||'待核对')+'</b>'+
    patchProgress(t)+(t.fix?'<span>'+escape(t.fix)+'</span>':'')+
    '<details><summary>查看试帧提示词</summary>'+referenceNotes(t.location?.study,t.review)+escape(t.prompt)+'</details></div>';
}
function shots() {
  const s = plan.shots,
    seconds = s.reduce((t, c) => t + c.seconds, 0);
  $('actions').innerHTML =
    (s.length ? btn('insert', '插入实拍') : '') +
    (data.approved.frames
      ? btn('build', '生成工程', 'main')
      : btn(
          data.approved.script ? 'frames' : 'script',
          data.approved.script ? '确认画面' : '确认分镜',
          'main',
        ));
  if (!s.length) {
    $('actions').innerHTML = btn('insert', '从实拍开始') + btn('draft', '填写分镜', 'main');
    return (
      heading('分镜') +
      '<div class="sheet empty"><svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"><path d="M2 5h20v14H2zM8 5v14m8-14v14"/></svg><h2>等待分镜设计</h2><p>可以让 Agent 根据已确认的方向设计分镜，或自己填写文案。插入实拍只会建立草稿。</p></div>'
    );
  }
  if (data.approved.frames && s.some((c) => !c.asset)) {
    $('actions').innerHTML =
      btn('insert', '插入实拍') + '<small>关键帧已确认，请在 Agent 对话中继续制作视频</small>';
  }
  return (
    heading(
      plan.design?.title || w.ideas?.[w.selected]?.title || '镜头故事板',
      editor() + btn('multi', '多选') + (data.canUndo ? btn('undo', '撤销') : ''),
    ) +
    (w.editorial?.phase==='draft'?'<div class="sheet">分镜评审'+scriptPanel(w.ideas?.[w.selected]?.script||w.productScript,w.editorial,0)+'</div>':'') +
    productionBar(data.production) +
    (data.scene && !data.approved.script && s.some(c=>!frame(c)) ?
      '<p class="note">确认分镜后，助手按顺序准备画面。上一镜审核通过才继续，确认画面后再制作动态视频。</p>' : '') +
    `<div class="board-bar"><span>${s.length} 个镜头　/　${Number(seconds.toFixed(1))} 秒</span>
    <div class="modes"><button data-cmd="view:grid" aria-pressed="true"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/></svg>网格</button>
    <button data-cmd="view:list" aria-pressed="false"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11"/></svg>列表</button></div></div>` +
    '<div class="grid ' +
    (plan.landscape ? '' : 'portrait') +
    '">' +
    s
      .map((c, i) => {
        const a = displayedFrame(c,i),
          job = w.jobs?.findLast((j) => j.uid === c.uid);
        const step=data.scene?.shots?.[i];
        const progress=data.production?.rows[i];
        const pending=step && !a;
        const status=progress?.beat?.source?progress.method:progress?.sourceIndex>=0?'沿用已有素材':pending ? (step.anchor===i?'先准备代表画面':'沿用第 '+(step.anchor+1)+' 镜场景') : '';
        const line = [
          c.asset ? a?.role || a?.name : a ? '参考帧' : pending ? c.lens : '待补画面',
          c.locked ? '已锁定' : '',
          !progress && job?.status,
          c.text || c.cue,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          '<article class="item" data-shot="' +
          i +
          '">' +
          btnMedia(
            'shot:' + i,
            (pending ? '<div class="shot-plan"><b>'+escape(status)+'</b><span>结束时</span>'+escape(c.blocking?.end||step.issue)+'</div>' : picture(a, false, c.offset)) +
              '<span class="number">' +
              shotName(i) +
              '</span><span class="duration">' +
              Number(c.seconds) +
              's</span>',
            c.blocking?.action || c.cue || c.lens || c.text || shotName(i),
            line,
          ) +
          productionBadge(progress) + editPanel(c) + shotPrompts(progress) + trialBadge(i) +
          `<button class="more" data-cmd="detail:${i}" title="编辑${shotName(i)}" aria-label="编辑${shotName(i)}"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="M4 16L16 4a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4"/></svg></button>` +
          '</article>'
        );
      })
      .join('') +
    '</div>'
  );
}
function previewPage() {
  const f = data.film;
  $('actions').innerHTML = f
    ? (data.reviewAvailable&&(!version||version==='latest')?'<a href="/review?id='+encodeURIComponent(id)+'">审听与投放反馈</a>':'') + btn('studio', '专业编辑') + (data.finalReview?.status==='pass' && data.comparison?.state==='pass' && data.reviewAvailable && (!version||version==='latest')?btn('freeze','沉淀生产模板'):'') + (data.state === 'ready' ? btn('finish', '确认定稿', 'main') : '')
    : btn('shots', '查看分镜', 'main');
  if (!f)
    return (
      heading('工程预览') +
      '<div class="sheet empty"><svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"><path d="M2 4h20v16H2zM10 9l5 3-5 3z"/></svg><h2>还没有可预览的工程</h2><p>分镜配齐后生成工程。有多个工程时，从任务卡选择具体版本。</p></div>'
    );
  if (!f.simple)
    return (
      heading('工程预览') +
      '<div class="sheet"><p>此工程需要 Studio 显示复杂轨道或特效。独立 Studio 的选区尚未同步，请在对话中指明位置。</p>' +
      btn('studio', '在 Studio 中打开', 'main') +
      '</div>'
    );
  return (
    (!['ready','exported'].includes(data.state) ? '<p class="note">当前显示历史工程，后续改动尚未制作完成。</p>' : '') +
    '<div id="screen"></div><div id="transport"><button id="play" aria-label="播放或暂停">▶</button><input type="range" id="seek" min="0" step=".01" aria-label="工程时间"><span id="clock"></span></div><div class="strip" id="strip"></div><div class="split"><small>时间线试播 · 样式与混音请在 Studio 核对</small><div class="tools"><button id="range">设置起点</button><button id="box">框选画面</button></div></div>'
  );
}
function show(next, passive = false) {
  preview?.pause();
  preview = null;
  page = next;
  document.body.dataset.page = page;
  chosen = [];
  multi = false;
  sessionStorage.setItem(key, page);
  document
    .querySelectorAll('nav button')
    .forEach((b) => b.setAttribute('aria-current', String(b.dataset.page === page)));
  $('canvas').innerHTML = planningPanel(data.planning) + { assets, ideas, shots, preview: previewPage }[page]();
  if (page === 'preview' && data.film?.simple)
    preview = player(
      data.film,
      (c) => api + '&action=media&rev=' + data.film.revision + '&key=' + c.key,
      select,
      notice,
    );
  if (!pinned) {
    selection = null;
    $('pin').hidden = $('clear').hidden = true;
    $('reference').className = '';
    $('reference').textContent = '选中内容后，在 Agent 对话中说出修改意见';
    if (!passive) select({ kind: 'project' }, data.config.title || id.slice(9));
  }
}
function displayAgent(task) {
  const box = $('agent-status');
  $('pick-skill').textContent =
    task?.creativeSkill && task.state !== 'done' ? '本次 · ' + task.creativeSkill.name : '创作技能';
  box.hidden = !task;
  if (!task) return;
  const mode = task.automatic ? 'automatic' : task.state;
  const labels = {
    reserved: '已选好技能',
    automatic: '等待自动领取',
    pending: '待处理',
    manual: '需要继续',
    running: 'Agent 处理中',
    done: 'Agent 已回复',
  };
  const detail =
    (task.creativeSkill ? task.creativeSkill.name + ' v' + task.creativeSkill.version + ' · ' : '') +
    (mode === 'done'
      ? task.message
      : mode === 'reserved'
        ? '下次创作自动使用一次。' + (task.message || '')
        : ['pending', 'manual'].includes(mode)
          ? [task.message, task.label, '在 Agent 对话中说“继续”'].filter(Boolean).join(' · ')
          : task.label);
  if (box.dataset.mode === mode && box.lastElementChild.textContent === detail) return;
  box.dataset.mode = mode;
  box.firstElementChild.textContent = labels[mode];
  box.lastElementChild.textContent = detail;
}
async function load(next) {
  const openPrompts=new Set([...document.querySelectorAll('.shot-prompts[open]')].map(el=>el.dataset.prompt));
  const previous = data?.token;
  clearTimeout(expires);
  const restoring = !previous && params.get('resume') === '1';
  data = await request(api + (restoring ? '&restore=1' : ''));
  if (restoring) next = data.resume?.page;
  displayAgent(data.agent);
  $('craft').hidden = !data.craft?.length;
  $('craft').textContent = craftLabel();
  plan = data.plan;
  w = plan.workspace;
  stale = false;
  notice('');
  pinned = null;
  $('name').textContent = data.config.title || id.slice(9);
  document.title = $('name').textContent + ' · 快剪';
  $('route').textContent = routes[w.route || data.config.kind] || '创作空间';
  $('phase').textContent =
    data.stage ||
    w.log?.findLast((l) => l.stage)?.stage ||
    (plan.design ? '查看设计稿' : plan.shots.length ? '查看分镜' : data.film ? '工程可预览' : '整理素材');
  const initial = pages.includes(next)
    ? next
    : w.discovery || w.audiencePending || (data.state === 'paused' && /创意/.test(data.stage))
      ? 'ideas'
      : data.state === 'ready' && data.film
        ? 'preview'
        : plan.shots.length
          ? 'shots'
          : w.ideas?.length
            ? 'ideas'
            : data.film
              ? 'preview'
              : 'assets';
  show(initial, restoring || (!!previous && document.hidden));
  for (const el of document.querySelectorAll('.shot-prompts')) el.open=openPrompts.has(el.dataset.prompt);
  if (restoring) {
    const point = data.resume;
    if (point?.changed) notice('项目已更新，已载入当前进度。请重新选择修改位置。');
    else if (point?.index != null) {
      const target = document.querySelector('[data-shot="' + point.index + '"]');
      target?.scrollIntoView({ block: 'center' });
      target?.querySelector('button')?.focus({ preventScroll: true });
      notice('已回到上次查看的' + shotName(point.index) + '。点击画面即可引用。');
    } else if (point?.t != null) preview?.seek(point.t, false);
    if (!pinned) {
      selection = { kind: 'project', page, label: data.config.title || id.slice(9), passive: true };
      publish();
    }
    const url = new URL(location.href);
    url.searchParams.delete('resume');
    url.searchParams.set('page', initial);
    history.replaceState(null, '', url);
  }
}
async function change(action, payload = {}, next = page) {
  const result = await request(api + '&action=change&token=' + data.token, { action, ...payload });
  $('panel').close();
  await load(next);
  if (action === 'choose' || action === 'approve') notice('已保存本次确认。');
  return result;
}
function choose(i) {
  if (pinned) return notice('当前引用已固定，请先解除再选择其他镜头。');
  if (!multi) chosen = [i];
  else chosen = chosen.includes(i) ? chosen.filter((n) => n !== i) : [...chosen, i];
  document
    .querySelectorAll('[data-shot]')
    .forEach((el) => el.classList.toggle('selected', chosen.includes(+el.dataset.shot)));
  if (!chosen.length) {
    selection = null;
    publish();
    return;
  }
  select({ kind: 'shot', indices: chosen }, chosen.map(shotName).join('、'));
}
function displayedFrame(c,i) {
  const t=data.production?.trial;
  if (i===0 && t?.uid===c.uid && t.status==='pass') return asset(t.asset);
  return frame(c);
}
function detail(i) {
  const c = plan.shots[i],
    a = displayedFrame(c,i);
  dialog(
    '<h2>' +
      shotName(i) +
      '　' +
      escape(c.lens) +
      '</h2>' +
      picture(a, true, c.offset) +
      '<div class="tools">' +
      (c.keyframes || [])
        .map((f, k) =>
          btn(
            'frame:' + i + ':' + k,
            (c.frame || c.keyframes[0].id) === f.id ? '✓ 画面 ' + (k + 1) : '画面 ' + (k + 1),
          ),
        )
        .join('') +
      '</div>' +
      '<label>画面<textarea id="cue">' +
      escape(c.cue) +
      '</textarea></label><label>字幕 / 对白<textarea id="text">' +
      escape(c.text) +
      '</textarea></label>' +
      '<label>时长 <input type="number" min=".1" step=".1" max="600" id="seconds" value="' +
      Number(c.seconds) +
      '"> 秒</label>' +
      '<label><input type="checkbox" id="locked" ' +
      (c.locked ? 'checked' : '') +
      '> 锁定画面</label>' +
      (a?.hasAudio
        ? '<label><input type="checkbox" id="sound" ' +
          (c.originalSound ? 'checked' : '') +
          '> 保留现场声</label>'
        : '') +
      '<div class="tools">' +
      btn('replace:' + i, '替换实拍') +
      btn('reuse:' + i, '从素材选') +
      btn('edit:' + i, '保存修改', 'main') +
      '</div>',
  );
}
function pick(mode, index) {
  if (mode === 'insert' && plan.shots.length && !Number.isInteger(index))
    return notice('先选择一个镜头，实拍将插在它后面。');
  uploadMode = { mode, index, uid: plan.shots[index]?.uid };
  $('pick').multiple = mode === 'upload';
  $('pick').click();
}
async function upload(files, mode) {
  if (!files.length) return;
  if (mode.mode !== 'upload' && files.length !== 1) throw Error('一次请选择一个镜头素材');
  let token = data.token;
  for (const [i, file] of files.entries()) {
    notice('正在导入 ' + (i + 1) + ' / ' + files.length + '　' + file.name);
    const query = new URLSearchParams({
      action: 'upload',
      more: i + 1 < files.length || mode.mode !== 'upload' ? '1' : '0',
      name: file.name,
      role: mode.mode === 'upload' ? role : '实拍',
      token,
    });
    const res = await fetch(api + '&' + query, { method: 'POST', body: file }),
      result = await res.json();
    if (!res.ok) throw Error(result.error);
    token = result.token;
    if (mode.mode !== 'upload') {
      await request(api + '&action=change&token=' + token, {
        action: mode.mode,
        uid: mode.uid,
        asset: result.asset,
      });
    }
  }
  $('panel').close();
  await load(mode.mode === 'upload' ? 'assets' : 'shots');
}
async function command(cmd) {
  const [act, n, k] = cmd.split(':'),
    i = Number(n),
    s = plan.shots[i],
    uid = s?.uid;
  if (pinned && ['detail', 'asset', 'idea', 'multi', 'frame'].includes(act))
    return notice('当前引用已固定，请先解除再选择其他内容。');
  switch (act) {
    case 'view':
      $('canvas')
        .querySelector('.grid')
        .classList.toggle('rows', n === 'list');
      document
        .querySelectorAll('.modes button')
        .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cmd === cmd)));
      return;
    case 'refresh':
      return load(page);
    case 'brief':
      return dialog(
        '<h2>创作需求</h2><select id="kind">' +
          Object.entries(routes)
            .map(([v, t]) => option(v, t, w.route || data.config.kind))
            .join('') +
          '</select><label>平台、受众、声音和画面要求<textarea id="brief" rows="6">' +
          escape(w.brief ?? data.config.brief) +
          '</textarea></label>' +
          btn('saveBrief', '保存需求', 'main'),
      );
    case 'saveBrief':
      return change('brief', { brief: $('brief').value, route: $('kind').value });
    case 'upload':
      return pick('upload');
    case 'insert':
      return pick('insert', chosen.length === 1 ? chosen[0] : undefined);
    case 'replace':
      return pick('replace', i);
    case 'asset': {
      const a = plan.assets[i];
      select({ kind: 'asset', asset: a.id }, a.name);
      dialog('<h2>' + escape(a.name) + '</h2>' + picture(a, true));
      const v = $('content').querySelector('video,audio');
      if (v)
        v.onpause = () => {
          if (v.isConnected)
            select(
              { kind: 'asset', asset: a.id, sourceTime: v.currentTime },
              a.name + ' · ' + v.currentTime.toFixed(2) + ' 秒',
            );
        };
      return;
    }
    case 'ideas':
    case 'shots':
      return show(act);
    case 'idea': {
      const idea = w.ideas[i];
      select({ kind: 'idea', idea: i }, idea.title);
      return dialog(
        '<h2>' +
          escape(idea.title) +
          '</h2><p>' +
          escape(idea.detail) +
          '</p>' +
          btn('choose:' + i, '采用这个方案', 'main'),
      );
    }
    case 'choose':
      return change('choose', { index: i }, 'shots');
    case 'ideaForm':
      return dialog(
        '<h2>添加创意</h2><label>方案名 <input id="heading" maxlength="80"></label><label>内容<textarea id="detail" rows="6"></textarea></label>' +
          btn('addIdea', '添加方案', 'main'),
      );
    case 'addIdea':
      return change('ideas', {
        analysis: w.analysis,
        ideas: [...(w.ideas || []), { title: $('heading').value, detail: $('detail').value }],
      });
    case 'draft':
      return dialog(
        '<h2>填写分镜</h2><label>每行一个镜头<textarea id="draft" rows="8"></textarea></label>' +
          btn('saveDraft', '保存分镜', 'main'),
      );
    case 'saveDraft':
      return change('draft', {
        shots: $('draft')
          .value.split(/\r?\n/)
          .filter((l) => l.trim())
          .map((text) => ({ text, seconds: 3 })),
      });
    case 'shot':
      return choose(i);
    case 'multi':
      multi = !multi;
      chosen = [];
      showSelectionMode();
      return;
    case 'detail':
      multi = false;
      choose(i);
      return detail(i);
    case 'frame': {
      const f = s.keyframes[+k];
      select({ kind: 'shot', indices: [i], asset: f.id }, shotName(i) + ' · 画面 ' + (+k + 1));
      return dialog(
        '<h2>' +
          shotName(i) +
          ' · 候选画面</h2>' +
          picture(asset(f.id), true) +
          '<p>' +
          escape(f.note) +
          '</p>' +
          btn('detail:' + i, '返回') +
          btn('useFrame:' + i + ':' + k, '选作参考画面', 'main'),
      );
    }
    case 'useFrame':
      return change('edit', { uid, frame: s.keyframes[+k].id });
    case 'edit':
      return change('edit', {
        uid,
        seconds: $('seconds').valueAsNumber,
        locked: $('locked').checked,
        originalSound: $('sound')?.checked,
        text: $('text').value,
        cue: $('cue').value,
      });
    case 'reuse':
      return dialog(
        '<h2>选择可剪素材</h2><div class="grid">' +
          (plan.assets
            .map((a, j) =>
              a.kind === 'audio' || (a.role && !['可剪素材', '实拍'].includes(a.role))
                ? ''
                : btnMedia('reuseAsset:' + i + ':' + j, picture(a), a.name, '替换当前镜头'),
            )
            .join('') || '请先在素材页标记可剪素材。') +
          '</div>',
      );
    case 'reuseAsset':
      return change('replace', { uid, asset: plan.assets[+k].id });
    case 'undo':
      return change('undo');
    case 'pauseRun':
    case 'resumeRun':
      return change('production',{op:act==='pauseRun'?'pause':'resume'});
    case 'script':
    case 'frames':
      return change('approve', { key: act });
    case 'build':
      notice('正在生成工程…');
      await request(story + '&action=build&revision=' + plan.revision, {});
      return load('preview');
    case 'studio':
      return request(studio + '/open' + (version ? '/' + encodeURIComponent(version) : ''), {});
    case 'freeze': {
      const t=await request('/api/batches',{action:'freeze',id,version,token:data.token});
      notice('生产模板已保存 · 第 '+t.version+' 版。批量创作时可选择使用。');
      return;
    }
    case 'finish':
      return dialog(
        '<h2>确认当前工程并导出？</h2>' + (data.craft?.length ? '<p>'+escape(craftLabel())+'。审核记录不代替完整审片。</p>' : '') + '<p>请先在 Studio 审看当前版本。确认后会渲染并更新本机交付目录，不会发布到社交平台。</p><div class="tools">' +
          btn('studio', '在 Studio 核对') +
          btn('export', '确认定稿并导出', 'main') +
          '</div>',
      );
    case 'export': {
      if ((await request(api + '&action=poll')).token !== data.token) throw Error('工程有更新，请重新预览');
      $('panel').close();
      notice('正在导出并校验，请稍候…');
      await request(
        studio +
          '/edit/export?' +
          new URLSearchParams({ version: version || 'latest', revision: data.film.updatedAt }),
        {},
      );
      location.assign('/delivery');
      return;
    }
  }
}
function showSelectionMode() {
  document.querySelector('[data-cmd="multi"]').textContent = multi ? '结束多选' : '多选';
  document.querySelectorAll('.selected').forEach((n) => n.classList.remove('selected'));
  if (!pinned) {
    selection = null;
    publish();
  }
}
async function run(work) {
  if (working) return;
  working = true;
  try {
    await work();
  } catch (e) {
    $('panel').close();
    notice(e.message, true);
  } finally {
    working = false;
  }
}
$('pin').onclick = () => {
  pinned = pinned ? null : selection;
  publish();
};
$('clear').onclick = () => {
  selection = pinned = null;
  chosen = [];
  document.querySelectorAll('.selected').forEach((n) => n.classList.remove('selected'));
  publish();
};
$('history').onclick = () =>
  dialog(
    '<h2>修改记录</h2>' +
      ((w?.log || [])
        .slice()
        .reverse()
        .map(
          (l) =>
            '<p>' +
            new Date(l.at).toLocaleString('zh-CN') +
            '　' +
            escape(
              l.stage ||
                {
                  edit: '调整镜头',
                  undo: '撤销修改',
                  insert: '插入实拍',
                  replace: '替换素材',
                  role: '调整用途',
                  job: '更新生成进度',
                }[l.action] ||
                l.action,
            ) +
            '</p>',
        )
        .join('') || '暂无修改'),
  );
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !data || working) return;
  if(b.dataset.defer)return run(()=>change('assistance',{rows:[{id:b.dataset.defer,state:'defer'}]}));
  if (b.dataset.page) show(b.dataset.page);
  if (b.dataset.cmd) run(() => command(b.dataset.cmd));
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'role') role = e.target.value;
  if (e.target.dataset.role)
    run(() => change('role', { asset: plan.assets[+e.target.dataset.role].id, role: e.target.value }));
});
$('pick').onchange = () => {
  const list = Array.from($('pick').files);
  $('pick').value = '';
  run(() => upload(list, uploadMode));
};
document.ondragover = (e) => {
  e.preventDefault();
  document.body.classList.add('drag');
};
document.ondragleave = () => document.body.classList.remove('drag');
document.ondrop = (e) => {
  e.preventDefault();
  document.body.classList.remove('drag');
  run(() => upload(Array.from(e.dataTransfer.files), { mode: 'upload' }));
};
window.addEventListener('pagehide', () => {
  if (data)
    fetch(api + '&action=context&token=' + data.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tab, close: true }),
      keepalive: true,
    }).catch(() => {});
});
setInterval(async () => {
  if (!data || working || document.hidden || (stale && page!=='shots')) return;
  try {
    const since=data.token;
    const result = await request(api + '&action=poll&since='+encodeURIComponent(since)+(page==='shots'?'&watch=shots':''));
    if (working || since!==data.token) return;
    if (result.production && page==='shots' && result.production.rows.length===plan.shots.length &&
        result.production.rows.every((r,i)=>r.uid===plan.shots[i].uid)) {
      const bar=document.querySelector('.run-bar');
      if (bar) bar.outerHTML=productionBar(result.production);
      document.querySelectorAll('[data-shot] .run-badge:not(.trial)').forEach(el=>{
        const row=result.production.rows[Number(el.closest('[data-shot]').dataset.shot)];
        if (row) el.outerHTML=productionBadge(row);
      });
    }
    if (stale) return;
    displayAgent(result.agent);
    if (result.token !== data.token) {
      if (
        !pinned &&
        !preview?.playing &&
        !Array.from(document.querySelectorAll('video,audio')).some((v) => !v.paused) &&
        !$('panel').open &&
        !document.querySelector('textarea:focus,input:focus,select:focus') &&
        result.event?.token === result.token
      ) {
        lastEvent = result.event.at;
        await run(() => load(result.event.page));
        return;
      }
      if (
        pinned ||
        document.querySelector('textarea:focus,input:focus,select:focus') ||
        preview?.playing ||
        $('panel').open ||
        Array.from(document.querySelectorAll('video,audio')).some((v) => !v.paused)
      ) {
        stale = true;
        notice('项目有新版本，原引用已失效。', true);
        return;
      }
      return run(() => load(page));
    }
    const event = result.event;
    if (
      event?.at > lastEvent &&
      event.token === data.token &&
      !pinned &&
      !preview?.playing &&
      !$('panel').open
    ) {
      lastEvent = event.at;
      show(event.page, true);
      if (event.index != null) {
        const target = document.querySelector('[data-shot="' + event.index + '"]');
        target?.classList.add('selected');
        target?.scrollIntoView({ block: 'center' });
      }
      if (event.t != null) preview?.seek(event.t, false);
    }
  } catch {
    notice('工作台连接中断，正在重试', true);
  }
}, 1200);
run(() => load(params.get('page') || sessionStorage.getItem(key)));

$('pick-skill').onclick = () =>
  run(async () => {
    const [skills, task, historyRows] = await Promise.all([
      request('/api/skills?choices'),
      request(api + '&action=poll'),
      request(api + '&action=skill-history'),
    ]);
    if (task.token !== data.token) throw Error('项目已更新，请先刷新');
    const agent = task.agent,
      current = agent?.state !== 'done' && agent?.creativeSkill;
    const running = agent?.state === 'running',
      consult = !agent || agent.state === 'done' || agent.kind === 'consult';
    dialog(
      '<h2>使用创作技能</h2><p>' +
        (running
          ? '当前待办正在处理，结束后可再次选择。'
          : consult
            ? '试评当前项目，只给建议，不改动分镜。'
            : '用于「' + escape(agent.label) + '」，下一次待办不会沿用。') +
        '</p><a href="/skills" target="_blank" rel="noopener" class="outline">管理 / 创建技能 ↗</a>' +
        (skills.length && !running
          ? '<label>本次使用<select id="use-skill"><option value="">请选择技能</option>' +
            skills.map((s) => option(s.id, s.name + ' · v' + s.version, current?.id)).join('') +
            '</select></label><p id="skill-summary"></p>' +
            '<label>这次想让它关注什么？（选填）<textarea rows="3" id="skill-note" maxlength="500" placeholder="例如，检查产品使用动作是否自然">' +
            escape(current?.note) +
            '</textarea></label>' +
            '<button class="main" id="apply-skill">' +
            (consult ? '提交试评' : agent?.state === 'reserved' ? '用于下次创作' : '仅本次使用') +
            '</button>'
          : !skills.length
            ? '<p>暂无可用技能。在技能库中创建或启用后，重新打开这里。</p>'
            : '') +
        (current && !running ? '<button id="clear-skill">取消本次选择</button>' : '') +
        '<h3>最近选择</h3>' +
        historyRows
          .map(
            (row) =>
              '<p>' +
              escape(row.name) +
              ' v' +
              row.version +
              ' · ' +
              escape(row.stage) +
              ' · ' +
              new Date(row.at).toLocaleString() +
              '</p>',
          )
          .join(''),
    );
    const select = $('use-skill');
    function apply(s) {
      return run(async () => {
        const result = await request(api + '&action=skill&token=' + task.token, {
          skill: s?.id,
          revision: s?.revision,
          task: agent?.task,
          note: $('skill-note')?.value || '',
          page,
        });
        $('panel').close();
        displayAgent(result);
        notice(s ? '已选择「' + s.name + '」。在对话中说“继续”处理本次待办。' : '已取消本次选择');
      });
    }
    if (select) {
      const selected = () => skills.find((s) => s.id === select.value);
      select.onchange = () => {
        const s = selected();
        $('skill-summary').textContent = s ? (s.goal ? s.goal + ' · ' : '') + s.count + ' 条生效经验' : '';
        $('apply-skill').disabled = !s;
      };
      select.onchange();
      $('apply-skill').onclick = () => apply(selected());
    }
    if ($('clear-skill')) $('clear-skill').onclick = () => apply(null);
  });

if(params.get('batch')){
 const back=document.querySelector('header a')
 back.href='/batches?id='+encodeURIComponent(params.get('batch'))
 back.textContent='‹ 返回批次'
}

const compareStates={waiting:'待生成工程',pending:'待对比',stale:'需复审',pass:'通过',unknown:'证据不足',fail:'需修正'};
function comparisonPanel(){
  const view=data.comparison;
  if(!view)return '';
  const rules=(data.craft||[]).filter(r=>r.skill);
  const skillSummary=rules.length?'正式绑定 '+[...new Set(rules.map(r=>r.skill+' v'+r.version))].join('、')+
    ' · 成片通过 '+rules.filter(r=>r.checks.film.status==='pass').length+'/'+rules.length:'当前方案未绑定个人技能规则';
  const list=view.notes.map(v=>'<li>'+escape(v)+'</li>').join('');
  return '<section class="craft-row"><h3>成片对比 · '+escape(compareStates[view.state])+'</h3>'+
    '<p>'+escape(skillSummary)+'</p>'+(view.refs.length?'':'<p>缺少参考片，仅核验当前工程</p>')+
    (list?'<ul>'+list+'</ul>':'')+(view.stop?'<p>'+escape(view.stop)+'</p>':'')+
    view.rows.map(r=>'<details><summary>'+escape(r.label)+' · '+escape(compareStates[r.status]||'待审看')+'</summary><p>'+escape(r.question)+'</p>'+
      (r.reference?'<p>参考片 '+escape(asset(r.reference.id)?.name)+' '+escape(r.reference.range.join('–'))+' 秒 · '+escape(r.reference.evidence)+'</p>':'')+
      (r.range?'<p>当前工程 <button class="outline" data-jump="'+Number(r.range[0])+'">'+escape(r.range.join('–'))+' 秒 ↗</button> '+escape(r.evidence)+'</p>':'')+
      (r.reason?'<p>'+escape(r.reason)+'</p>':'')+
      (r.status && r.status!=='pass'?'<p>修正建议 · '+escape(r.fix)+'</p>':'')+'</details>').join('')+
    view.previous.filter(h=>h.repair?.applied).map(h=>'<p>已重剪 · '+escape(h.issues.map(x=>x.fix).join('，'))+'</p>').join('')+'</section>';
}
function craftLabel() {
  if(data.comparison?.key)return '成片对比 · '+compareStates[data.comparison.state];
  const rows = data.craft || [];
  const failed = rows.filter(r => r.unresolved.length).length;
  const stale = rows.filter(r => Object.values(r.checks).some(c => c.status === 'stale')).length;
  const passed = rows.filter(r => r.checks.film.status === 'pass').length;
  if (data.scene?.next!=null) return '创作检查 · 镜头 '+(data.scene.next+1)+' 待核对';
  return '创作检查 · 工程通过 ' + passed + '/' + rows.length +
    (failed ? ' · 未解决 ' + failed : '') + (stale ? ' · 待复核 ' + stale : '');
}
$('craft').onclick = () => {
  const labels = {script:'分镜',frames:'画面',footage:'素材',film:'工程'};
  const states = {pass:'通过',fail:'需修正',unknown:'无法判断',waiting:'待准备',pending:'待审核',stale:'已变更，待复核'};
  dialog('<h2>创作检查</h2><p>在对话里提出修改，助手会记录原因和复核依据。以下记录不代表确认定稿。</p>' +
    comparisonPanel() + sceneSummary(data.scene,states) + data.craft.map(r => {
      const positions = r.uids?.map(uid => data.plan.shots.findIndex(s=>s.uid===uid)+1);
      const scope = positions?.length ? '镜头 ' + positions.map(i=>i||'已移除').join('、') : '全片';
      const detail = [['观察',r.observed],['意图',r.intent],['适用',r.applies],['可变',r.vary],
        ['避免',r.avoid],['生成',r.generate],['剪辑',r.edit],['验收',r.test],['补救',r.fix]];
      return '<article class="craft-row"><small>'+escape([scope,r.skill,r.source,r.range?.join('–') && r.range.join('–')+' 秒'].filter(Boolean).join(' · '))+
        '</small><h3>'+escape(r.text)+'</h3>'+escape(r.reason)+
        '<details><summary>查看执行方法</summary>'+detail.filter(([,v])=>v).map(([k,v])=>'<p>'+k+'　'+escape(v)+'</p>').join('')+'</details>'+
        Object.entries(r.checks).map(([stage,{status,last}])=>{
          const jump = last?.range && status!=='stale' && data.film?.simple;
          return '<p data-verdict="'+status+'">'+labels[stage]+'　'+states[status]+
            (last?' · '+(status==='stale'?'旧版记录　':'')+escape(last.evidence):'')+
            (jump?' <button class="outline" data-jump="'+Number(last.range[0])+'">'+escape(last.range.join('–'))+' 秒 ↗</button>':'')+'</p>';
        }).join('')+
        (r.failures?'<b>历史问题 '+r.failures+' 次</b>'+r.memory.map(m=>'<p>'+escape(labels[m.stage]+' · '+m.evidence+' · '+m.cause+' → '+m.fix+(m.verifiedBy?' · 复核 '+m.verifiedBy:' · 未复核'))+'</p>').join(''):'')+'</article>';
    }).join(''));
  for(const button of $('content').querySelectorAll('[data-jump]')) button.onclick=()=>{
    $('panel').close();
    show('preview',true);
    preview?.seek(Number(button.dataset.jump),false);
  };
};

function sceneSummary(scene,states) {
  if (!scene) return '';
  return '<h3>场景与动作</h3><p>'+escape(scene.action)+'</p>'+
    scene.locations.map((s,i)=>'<article class="craft-row"><b>'+escape(s.place)+'</b><p>'+
      escape([s.market,s.person,s.trigger].join(' · '))+'</p><p>'+escape(s.basis)+'</p>'+
      '<details><summary>连续镜头保持一致</summary><p>'+escape([s.camera,s.light,s.layout,s.product].join(' · '))+
      '</p><p>避免　'+escape(s.avoid)+'</p></details>'+
      scene.shots.filter(r=>r.location===i).map(r=>{
        const step=r.image.status==='pass'?r.film:r.image;
        const log=step.last;
        const jump=step.status!=='stale' && log?.range && data.film?.simple;
        return '<p data-verdict="'+step.status+'">镜头 '+(r.index+1)+(r.anchor===r.index?' · 代表画面':' · 对照镜头 '+(r.anchor+1))+
          ' · '+(step===r.film?'工程':'素材')+' '+escape(r.issue||states[step.status])+
          (log?'<br>'+escape([step.status==='stale'?'旧版':'',log.evidence,log.reality?.surroundings,log.reality?.viewpoint,log.cause,log.fix,log.recheck].filter(Boolean).join(' · ')):'')+
          (jump?' <button class="outline" data-jump="'+Number(log.range[0])+'">查看区间 ↗</button>':'')+'</p>';
      }).join('')+'</article>').join('');
}
