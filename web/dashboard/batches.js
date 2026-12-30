const $ = (s) => document.querySelector(s),
  app = $('#app'),
  msg = $('#msg'),
  params = new URLSearchParams(location.search),
  id = params.get('id'),
  api = '/api/batches',
  esc = (x) =>
    String(x ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;'),
  enc = encodeURIComponent;
let b,
  skills = [],
  busy = false,
  filter = '',
  group = '',
  selected = new Map(),
  page = 0;
const btn = (text, k, main = false) =>
  '<button type="button" data-action="' + k + '" class="' + (main ? 'main' : '') + '">' + text + '</button>';
const link = (x, p = 'assets') =>
  '/workspace?' + new URLSearchParams({ batch: id, id: x, version: p === 'assets' ? '' : 'latest', page: p });
const options = (arr) => arr.map((x) => '<option>' + esc(x) + '</option>').join('');
async function call(url, body) {
  const r = await fetch(
      url,
      body
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
        : { cache: 'no-store' },
    ),
    data = await r.json();
  if (!r.ok) throw Error(data.error || '操作失败');
  return data;
}
function ask(text, action) {
  $('#question').textContent = text;
  $('#yes').textContent = action;
  const d = $('dialog');
  d.showModal();
  return new Promise((resolve) => {
    d.oncancel = () => resolve(false);
    $('#cancel').onclick = () => {
      d.close();
      resolve(false);
    };
    $('#yes').onclick = () => {
      d.close();
      resolve(true);
    };
  });
}
async function guard(fn) {
  if (busy) return;
  busy = true;
  msg.textContent = '';
  try {
    await fn();
  } catch (e) {
    msg.textContent = e.message;
    msg.scrollIntoView({ block: 'nearest' });
  } finally {
    busy = false;
  }
}
async function home() {
  const data = await call(api);
  skills = data.skills;
  const src = params.get('from') ? await call(api + '?id=' + enc(params.get('from'))) : null;
  const item = src?.items.find((x) => x.no === Number(params.get('no')));
  app.innerHTML =
    '<article><h1>' +
    (item ? '按第 ' + item.no + ' 条追加创作' : '新建批量创作') +
    '</h1><p>先制定策略，再按授权范围制作独立的竖屏工程。</p><form><div class="fields"><label>批次名称<input name="title" required maxlength="40" placeholder="例如 窗户清洁刷 · 菲律宾" value="' +
    esc(src?.title.slice(0, 36) || '') +
    '"></label><label>视频总数<input name="n" type="number" min="1" max="500" value="' +
    (item ? 10 : 100) +
    '" required></label><label>创作方式<select name="type">' +
    options(['一品多创', '多品同创', '素材混剪', '多市场本地化']) +
    '</select></label><label>产品生产模板<select name="recipe"><option value="">自由策划</option>'+
    (data.recipes||[]).map(t=>'<option value="'+esc(t.key)+'">'+esc(t.name)+' · v'+t.version+' · '+t.count+' 镜</option>').join('')+
    '</select></label><label>模板变化方式<select name="variation">'+options(['组合裂变','开场测试','口播测试'])+
    '</select></label><label><input type="checkbox" name="library">复制本品资料与已审镜头原文件，仅复用已审区间</label><label>创作技能 · 本批次快照<select name="skill"><option value="">不使用技能</option>' +
    skills
      .map(
        (x) =>
          '<option value="' +
          esc(x.id) +
          '" ' +
          (x.id === src?.skill?.id ? 'selected' : '') +
          '>' +
          esc(x.path) +
          '</option>',
      )
      .join('') +
    '</select></label></div><br><label>创作要求<textarea name="brief" rows="4" required maxlength="4000" placeholder="产品、目标市场、语言、数量分配、拍摄限制…">' +
    esc(
      item
        ? src.brief +
            ' 参考工程 ' +
            item.id +
            ' 的结构，方向为 ' +
            src.groups[item.group].name +
            '，重新设计开场。'
        : '',
    ) +
    '</textarea></label><footer><label class="grow">审核方式<select name="mode">' +
    options(['样片审核', '精细审核', '自主制作']) +
    '</select></label><small id="help"></small><button class="main">创建并添加素材 →</button></footer></form></article><article><h2>我的批次</h2>' +
    data.batches
      .map(
        (x) =>
          '<div class="line row"><a class="grow" href="/batches?id=' +
          enc(x.id) +
          '">' +
          esc(x.title) +
          '</a>' +
          x.n +
          ' 条　' +
          x.mode +
          '<span class="badge">' +
          x.phase +
          '</span></div>',
      )
      .join('') +
    '</article>';
  const f = $('form');
  f.elements.mode.onchange = () =>
    ($('#help').textContent = [
      '每个方向先做一条，认可后再批量制作',
      '先逐条审核分镜和画面，再生成预览',
      '确认策略后直接制作，最后统一验收',
    ][f.elements.mode.selectedIndex]);
  f.elements.mode.onchange();
  f.onsubmit = (e) => {
    e.preventDefault();
    guard(async () => {
      const i = Object.fromEntries(new FormData(f));
      const data = await call(api, {
        ...i,
        action: 'create',
        library:!!i.recipe&&i.library==='on',
        n: Number(i.n),
        skillRev: skills.find((x) => x.id === i.skill)?.revision,
      });
      location.href = '/batches?id=' + enc(data.id);
    });
  };
}
function filtered() {
  return b.items.filter(
    (x) =>
      (b.phase !== '样片' || x.sample) &&
      (!filter || x.state === filter || (filter==='问题'&&['异常','需检查'].includes(x.state))) &&
      (group === '' || x.group === Number(group)),
  );
}
const ready = (x) => x.state === '待验收' && x.revision;
function draw() {
  const samples = b.phase === '样片',
    done = b.items.filter(x=>ready(x)||x.delivered).length,
    issues = b.items.filter(x=>['异常','需检查'].includes(x.state)).length;
  const stage =
    b.phase === '素材' ? 0 : ['规划', '策略'].includes(b.phase) ? 1 : samples ? 2 : done === b.n ? 4 : 3;
  for (const [no, rev] of selected) {
    let x = b.items[no - 1];
    if (!x || !ready(x) || rev !== x.revision) selected.delete(no);
  }
  let html =
    '<nav>' +
    ['本批素材', '创作策略', b.mode, '批量制作', '验收交付']
      .map((x, k) => '<span class="' + (k === stage ? 'active' : '') + '">' + (k + 1) + '　' + x + '</span>')
      .join('') +
    '</nav><article><div class="row"><h1 class="grow">' +
    esc(b.title) +
    '</h1>' +
    btn('刷新', 'refresh') +
    '<a href="' +
    link(id) +
    '">管理素材 ↗</a></div><p>' +
    b.type +
    '　·　' +
    b.n +
    ' 条　·　' +
    esc(b.skill ? b.skill.name + ' v' + b.skill.version : '未选技能') +
    '</p><p>' +
    esc(b.brief) +
    '</p>';
  if(b.recipe)html+='<details open><summary>'+esc(b.recipe.name)+' · v'+b.recipe.version+' · '+esc(b.variation)+'</summary>'+
    b.recipe.slots.map(s=>'<p>镜 '+s.index+' · '+esc(s.insight)+' · '+s.seconds+' 秒'+(s.proof?' · 核心证明':'')+(s.real?' · 必须实拍':'')+'</p>').join('')+'</details>';
  if(b.batchReview?.pass&&!b.batchReview.deliveredAt)html+=btn('登记已交付','delivered');
  if(b.batchReview)html+='<p>整批复核 · '+(b.batchReview.pass?'通过':b.batchReview.affected.length?'需要处理第 '+b.batchReview.affected.join('、')+' 条':'等待全部工程和审听完成')+'</p>';
  if(b.items.length)html+='<p>分镜差异初检 · '+b.audit.count+' 条 · '+b.audit.pairs+' 对 · '+b.audit.blocked+' 处冲突</p>'+
    btn('复核整批工程差异','audit')+btn('整批成片视觉审核','visual')+'<div id="audit-report"></div>';
  if (stage === 0)
    html +=
      '<div class="line row"><label>素材用途<select id="role">' +
      options(['产品外观', '使用说明', '风格参考', '实拍', '可剪素材','配音','音乐','音效']) +
      '</select></label><label class="grow">选择文件，可分组追加<input type="file" id="files" multiple accept="image/*,video/*,audio/*"></label></div>';
  html +=
    '<details ' +
    (stage === 0 ? 'open' : '') +
    '><summary>本批素材 · ' +
    b.assets.length +
    ' 份</summary>' +
    b.assets
      .map(
        (a) =>
          '<div class="row line"><span class="badge">' + esc(a.role) + '</span>' + esc(a.name) + '</div>',
      )
      .join('') +
    (b.scope ? btn('更新授权素材', 'extend') : '') +
    '</details>';
  if (b.agent === 'manual' && b.notice) html += '<p class="error">' + esc(b.notice) + '</p>';
  if (stage === 0)
    html +=
      '<footer><small class="grow">先添加产品图、参考片与实拍。仅明确标为实拍或可剪素材的画面会进入成片。</small><a class="link" href="' +
      link(id) +
      '">添加素材</a>' +
      btn('请求创作策略', 'plan', true) +
      '</footer>';
  if (stage >= 1 && stage < 4)
    html +=
      '<div class="row"><span class="badge">' +
      (b.paused
        ? '已暂停'
        : b.agent === 'running'
          ? '助手正在处理'
          : b.agent === 'pending' || b.agent === 'manual'
            ? '等待领取 · 可在对话中说「继续」'
            : b.running
              ? '正在生成工程'
              : b.phase) +
      '</span>' +
      (b.phase === '规划' || stage > 1
        ? btn(b.paused ? '继续制作' : '暂停制作', b.paused ? 'resume' : 'pause') +
          (!b.paused && !b.running && b.agent !== 'running' ? btn('重新接续', 'resume') : '')
        : '') +
      '</div>';
  if(b.campaign){
    const c=b.campaign;
    html+='<section class="sheet"><h3>投放组合 · 已策划 '+c.total+' 条</h3><p>'+esc((c.distribution||[]).map(x=>x.label+' × '+x.count).join(' / ')+' · '+c.motives.join(' / ')+' · '+c.metrics.join(' / '))+
      '<br>效果方向 '+c.proof+' 条 · 高难度 '+c.highRisk.length+' 条</p>'+
      c.warnings.map(x=>'<p>'+esc(x)+'</p>').join('')+
      c.requests.map(r=>'<p>'+esc(['优先补拍 '+r.priority,r.target,r.condition,r.baseline,r.action,...r.checks].join(' · '))+'</p>').join('')+'</section>';
  }
  if (b.groups.length)
    html +=
      '<details ' +
      (stage === 1 ? 'open' : '') +
      '><summary>创意方向 · ' +
      b.groups.length +
      ' 组</summary>' +
      b.groups
        .map(
          (g) =>
            '<div class="row line"><div class="grow"><b>' +
            esc(g.name) +
            '</b><p>' +
            esc(g.hook) +
            '</p></div>' +
            (stage === 1
              ? '<input type="number" min="1" aria-label="方向数量" value="' + g.count + '">'
              : g.count) +
            ' 条</div>',
        )
        .join('') +
      '</details>';
  if (b.phase === '策略')
    html +=
      '<footer>' +
      btn('重新设计', 'plan') +
      btn(
        samples ? '继续' : b.mode === '样片审核' ? '确认方向，制作样片' : '确认策略与制作范围',
        'authorize',
        true,
      ) +
      '</footer>';
  if (b.items.length) {
    const list = filtered(),
      pages = Math.ceil(list.length / 12);
    page = Math.max(0, Math.min(page, pages - 1));
    html +=
      '<br><div class="row"><strong class="grow">已生成 ' +
      done +
      ' / ' +
      b.n +
      ' 条　·　已交付 ' +
      b.items.filter((x) => x.state === '已交付').length +
      ' 条</strong>' +
      btn('异常 ' + issues, 'issues') +
      '</div><progress max="' +
      b.n +
      '" value="' +
      done +
      '"></progress>';
    if (samples)
      html +=
        '<footer><small class="grow">每组首条为样片。打开工程审看后，一次授权剩余视频。</small>' +
        btn('认可样片并批量制作', 'authorize', true) +
        '</footer>';
    html +=
      '</article><article><div class="row"><select id="filter" aria-label="状态"><option value="">全部状态</option>' +
      options(['问题','待设计','待逐镜制作','待配音对齐','待确认装配','装配中', '待审分镜', '排队', '待验收', '异常', '需检查','待审听','待批审','可交付', '已交付']) +
      '</select><select id="group" aria-label="方向"><option value="">全部方向</option>' +
      b.groups.map((g, i) => '<option value="' + i + '">' + esc(g.name) + '</option>').join('') +
      '</select>' +
      btn('全选可验收项', 'select') +
      btn('清空', 'clear') +
      '</div><div class="grid">' +
      list
        .slice(page * 12, page * 12 + 12)
        .map(
          (x) =>
            '<div class="tile">' +
            (x.id ? '<a href="' + link(x.id, x.revision ? 'preview' : 'shots') + '">' : '') +
            (x.revision
              ? '<img loading="lazy" alt="打开工程" src="/api/thumbnail?project=' +
                enc(x.id) +
                '&version=latest&v=' +
                x.revision +
                '">'
              : '<div class="cover">' + String(x.no).padStart(2, '0') + '</div>') +
            '<b>#' +
            x.no +
            ' ' +
            esc(b.groups[x.group].name) +
            '</b>' +
            (x.id ? '</a>' : '') +
            '<label>' +
            (ready(x)
              ? '<input type="checkbox" data-no="' + x.no + '" ' + (selected.has(x.no) ? 'checked' : '') + '>'
              : '') +
            (x.sample && b.mode === '样片审核' ? '样片 · ' : '') +
            x.state +
            '</label>' +
            (x.assessment?.value?'<small>'+esc('商业评分 '+x.assessment.value.score+(x.assessment.real?' · 效果实拍':' · AI 难度 '+x.assessment.risk.level)+' · '+x.assessment.method) + (x.assessment.creative?'<br>'+esc(['吸引力 '+x.assessment.creative.score+'/4',x.assessment.creative.form,...x.assessment.creative.gaps,...x.assessment.value.gaps,...x.assessment.risk.factors,...(x.assessment.insight?[x.assessment.insight.life,x.assessment.insight.objection,x.assessment.insight.swipe,x.assessment.creative.frames.join(" → ")]:[])].join(' · ')):'')+'</small>':'') +
            (x.state === '异常'
              ? '<small class="error">' + esc(x.error) + '</small>' + btn('重试', 'retry' + x.no)
              : '') +
            (x.state === '待审分镜' ? btn('查看并通过', 'approve' + x.no) : '') +
            (['待逐镜制作','待配音对齐','待确认装配'].includes(x.state)?'<a href="'+link(x.id,'shots')+'">进入子任务 · '+x.state+'</a>':'')+
            (x.delivered?'<a href="/review?id='+enc(x.id)+'">审听与投放反馈</a>':'')+
            (x.conflict&&x.verdict!=='fail'?btn('仅重做冲突条目','redo-'+x.no):'')+
            (x.verdict==='fail'?btn('按退回意见改稿','fix-'+x.no):'')+
            (x.verdict==="pass" && b.skill
              ? x.learned
                ? '已加入学习清单'
                : btn('加入样片学习', 'learn' + x.no)
              : '') +
            (x.revision ? '<a href="/batches?from=' + enc(id) + '&no=' + x.no + '">按这条追加 ↗</a>' : '') +
            '</div>',
        )
        .join('') +
      '</div><footer>' +
      (page ? btn('上一页', 'prev') : '') +
      '<small class="grow">' +
      (pages ? page + 1 : 0) +
      ' / ' +
      pages +
      ' 页</small>' +
      (page + 1 < pages ? btn('下一页', 'next') : '') +
      (selected.size ? btn('批量改稿', 'revise') : '') +
      btn('定稿并导出 ' + selected.size + ' 条', 'export', true) +
      '</footer>';
  }
  app.innerHTML = html + '</article>';
  if ($('#filter')) {
    $('#filter').value = filter;
    $('#group').value = group;
  }
}
async function refresh() {
  b = await call(api + '?id=' + enc(id));
  draw();
}
async function post(action, extra = {}) {
  b = await call(api, { id, rev: b.rev, action, ...extra });
  draw();
}
app.onchange = (e) => {
  const t = e.target;
  if (t.id === 'files')
    return guard(async () => {
      const ws = '/api/workspace?id=' + enc(id),
        role = $('#role').value;
      let { token } = await call(ws);
      for (const file of t.files) {
        msg.textContent = '导入 ' + file.name;
        const r = await fetch(
          ws + '&' + new URLSearchParams({ action: 'upload', role, token, name: file.name }),
          { method: 'POST', body: file },
        );
        const data = await r.json();
        if (!r.ok) throw Error(data.error);
        token = data.token;
      }
      msg.textContent = '';
      await refresh();
    });
  if (t.id === 'filter' || t.id === 'group') {
    if (t.id === 'filter') filter = t.value;
    else group = t.value;
    page = 0;
    selected.clear();
    draw();
  } else if (t.dataset.no) {
    const no = +t.dataset.no;
    if (t.checked) selected.set(no, b.items[no - 1].revision);
    else selected.delete(no);
    draw();
  }
};
app.onclick = (e) => {
  const a = e.target.dataset.action;
  if (!a) return;
  guard(async () => {
    if (a === 'refresh') return refresh();
    if(a==='delivered'){
      if(await ask('确认本批已经交付？只记录交付状态，不发送文件。','确认登记'))await post('delivered',{auditKey:b.batchReview.key});
      return;
    }
    if(a?.startsWith('redo-')){
      const x=b.items.find(x=>x.no===Number(a.slice(5)));
      if(x.conflict&&await ask('仅退回第 '+x.no+' 条重新设计，保留其他工程？','确认改稿'))
        await post('revise',{items:[{no:x.no,revision:x.revision,auditKey:b.batchReview.key}],note:'整批差异审核发现重复，重选冲突片段，保持测试变量并复核其他已完成条目'});
      return;
    }
    if(a?.startsWith('fix-')){
      const x=b.items.find(x=>x.no===Number(a.slice(4)));
      const info=await call(api,{action:'inspect',id:x.id});
      if(info.verdict?.status!=='fail')return refresh();
      if(await ask('按以下意见重新设计第 '+x.no+' 条？'+info.verdict.fix,'确认改稿'))
        await post('revise',{items:[{no:x.no,revision:x.revision,key:info.key}],note:info.verdict.fix});
      return;
    }
    if(a?.startsWith('pair-')){
      const [,left,right,key]=a.split('-');
      const note=$('#note-'+key).value;
      await call(api,{action:'resolveVisual',id,rev:b.rev,left:+left,right:+right,key,note});
      $('#audit-report').textContent='复核已记录，请重新查看整批结果';
      return;
    }
    if(a==='visual'){
      $('#audit-report').textContent='正在扫描本批成片…';
      const r=await call(api,{action:a,id,rev:b.rev});
      await refresh();
      $('#audit-report').innerHTML='<p>'+(r.pass?'通过':'待处理')+' · '+r.pairs+' 对 · 未就绪 '+r.missing.length+' 条 · 待审听或修正 '+esc(r.pending.join('、')||'无')+'</p>'+
        r.missing.slice(0,10).map(x=>'<p>第 '+x.no+' 条 · '+esc(x.reason)+'</p>').join('')+
        r.flags.map(x=>'<p>第 '+x.left+' / '+x.right+' 条 · '+({checked:'已核实',control:'受控复用',block:'高度相似',review:'需复核'})[x.level]+' · 匹配 '+x.percent+'% · 连续 '+x.seconds+' 秒 · 起点 '+esc(x.at?.join(' / '))+' 秒</p>'+(x.level==='review'?'<input placeholder="保留共用画面的具体依据" id="note-'+x.key+'">'+btn('记录逐对复核','pair-'+x.left+'-'+x.right+'-'+x.key):esc(x.note))).join('')+(r.engineeringConflicts?'工程冲突 '+r.engineeringConflicts+' 处':'')+(r.total>100?'仅展示前 100 项':'');
      return;
    }
    if(a==='audit'){
      const r=await call(api,{action:'audit',id,rev:b.rev});
      $('#audit-report').innerHTML='<p>已核对 '+r.count+' 条工程 · '+r.pairs+' 对 · '+r.blocked+' 对需修改 · '+r.missing.length+' 条未就绪'+(b.recipe?' · 含母版对照':'')+'</p>'+
        r.flags.map(f=>'<p class="'+(f.level==='block'?'error':'')+'">'+(f.left==='母版'?'母版':'第 '+f.left+' 条')+' 与第 '+f.right+' 条 · '+esc(f.reason)+' · 同源重叠 '+f.visual+'% · 口播文案 '+f.line+'% · 字幕 '+f.captions+'%</p>').join('')+
        (r.total>r.flags.length?'<p>仅显示前 100 项</p>':'');
      return;
    }
    if (a === 'extend') {
      if (await ask('将当前产品参考资料、可剪素材、实拍及音轨按分类授权给后续分镜，已制作工程不变。', '更新授权'))
        await post('extend', { source: b.source });
      return;
    }
    if (a === 'authorize') {
      if (!b.assets.some(x=>['实拍','可剪素材'].includes(x.role)||(!b.recipe&&x.role==='产品外观'&&b.groups.every(g=>g.need))))
        throw Error('请补充可剪素材、实拍或新品外观图。');
      const counts = Array.from(app.querySelectorAll('input[type=number]'), (el) => el.valueAsNumber);
      const versions = Object.fromEntries(b.items.filter((x) => x.sample).map((x) => [x.no, x.revision]));
      if (b.phase === '样片' && Object.values(versions).some((x) => !x))
        throw Error('请等待每个方向的样片生成并审看。');
      if (
        await ask(
          (b.phase === '样片'
            ? '认可当前 ' + b.groups.length + ' 条样片并制作其余 ' + (b.n - b.groups.length) + ' 条'
            : b.mode === '样片审核'
              ? '每个方向先做 1 条，共 ' + b.groups.length + ' 条样片'
              : '按策略设计 ' +
                b.n +
                ' 条，' +
                (b.mode === '精细审核' ? '逐条确认分镜后制作' : '素材齐备后制作预览')) +
            '。本机产品资料仅供参考，使用已授权音轨、可剪素材与实拍。缺少画面时建立待制作分镜，另行确认。不调用云生成，不自动导出。',
          '确认范围',
        )
      )
        await post(a, { counts, versions, source: b.source });
    } else if (a.startsWith('approve')) {
      const no = +a.slice(7),
        data = await call('/api/workspace?action=read&id=' + enc(b.items[no - 1].id));
      if (
        await ask(
          data.plan.shots
            .map((s, k) => k + 1 + ' · ' + s.seconds + ' 秒 ' + s.text + ' ' + s.cue)
            .join(' / ') + '。请先在工程核对画面。',
          '确认分镜和画面',
        )
      )
        await post('approve', { no, revision: data.plan.revision });
    } else if (a.startsWith('retry')) await post('retry', { no: +a.slice(5) });
    else if (a === 'export') {
      const jobs = [...selected];
      if (
        !jobs.length ||
        !(await ask(
          '确认已审看所选 ' +
            jobs.length +
            ' 条当前工程并定稿？将依次导出至各项目本机交付目录，版本变化时跳过。',
          '定稿并导出',
        ))
      )
        return;
      let errors = [];
      for (const [no, revision] of jobs) {
        msg.textContent = '正在导出第 ' + no + ' 条';
        try {
          await call(
            '/api/projects/' + enc(b.items[no - 1].id) + '/edit/export?version=latest&revision=' + revision,
            {},
          );
          selected.delete(no);
        } catch (e) {
          errors.push('#' + no + ' ' + e.message);
        }
      }
      await refresh();
      msg.textContent = errors.length ? errors.join(' · ') : '已导出并校验 ' + jobs.length + ' 条';
    } else if (['resume', 'pause', 'plan'].includes(a)) await post(a);
    else {
      if (a === 'select')
        filtered()
          .filter(ready)
          .forEach((x) => selected.set(x.no, x.revision));
      if (a === 'clear') selected.clear();
      if (a === 'issues') {
        filter = '问题';
        page = 0;
        selected.clear();
      }
      if (a === 'next') page++;
      if (a === 'prev') page--;
      draw();
    }
  });
};
guard(id ? refresh : home);
setInterval(async () => {
  if (
    !id ||
    busy ||
    !b ||
    b.phase === '素材' ||
    document.hidden ||
    document.activeElement?.matches('input,select') ||
    b.phase === '策略'
  )
    return;
  const old = b;
  try {
    const next = await call(api + '?id=' + enc(id));
    if (!busy && old === b && JSON.stringify(next) !== JSON.stringify(b)) {
      b = next;
      draw();
    }
  } catch (e) {
    msg.textContent = e.message;
  }
}, 4000);
