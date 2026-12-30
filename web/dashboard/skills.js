const $ = (s) => document.querySelector(s),
  modal = $('dialog');
const esc = (t) =>
  String(t ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const button = (act, label, key = '', style = '') =>
  '<button type="button" class="' +
  style +
  '" data-act="' +
  act +
  '" data-key="' +
  esc(key) +
  '">' +
  esc(label) +
  '</button>';
const date = (t) => new Date(t).toLocaleString('zh-CN');
let all = [],
  selected,
  tab = 'samples',
  submit,
  busy = false;
const live = (s) => s.versions.at(-1);
async function api(body, query = '') {
  const response = await fetch(
    '/api/skills' + query,
    body === undefined
      ? {}
      : body instanceof File
        ? { method: 'POST', body }
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  );
  const data = await response.json();
  if (!response.ok) throw Error(data.error || '无法保存');
  return data;
}
async function load(id = selected?.id) {
  all = await api();
  selected = all.find((s) => s.id === id) || all[0];
  render();
}
function render() {
  const s = selected;
  if (!s) {
    $('#library').innerHTML =
      '<div class="empty"><div><h2>从一条喜欢的样片开始</h2><p>给技能起个名字，告诉助手想学什么。比如「菲律宾家居带货」，重点看怎么拍出清洁前后的差别。</p>' +
      button('create', '创建第一个技能', '', 'primary') +
      '</div><div class="steps">' +
      [
        '添加样片|视频保存在本机，和项目素材分开。',
        '学习样片|对助手说「学习样片」，学到的经验自动生效。',
        '在项目里试用|每次只选一个技能，随时可以换。',
      ]
        .map(
          (line, i) =>
            '<div><b>0' +
            (i + 1) +
            '</b><strong>' +
            line.split('|')[0] +
            '</strong><p>' +
            line.split('|')[1] +
            '</p></div>',
        )
        .join('') +
      '</div></div>';
    return;
  }
  const v = live(s);
  $('#library').innerHTML =
    '<aside>' +
    all
      .map(
        (a) =>
          '<button style="margin-left:' +
          Math.min(a.depth * 15, 90) +
          'px" title="' +
          esc(a.path) +
          '" data-act="select" class="' +
          (a === s ? 'active' : '') +
          '" data-key="' +
          a.id +
          '"><strong>' +
          (a.depth ? '↳ ' : '') +
          esc(live(a).name) +
          '</strong><small>' +
          (a.disabled ? '已停用 · ' : '') +
          a.samples.length +
          ' 条样片 · ' +
          live(a).rules.length +
          ' 条生效经验</small></button>',
      )
      .join('') +
    '</aside><article>' +
    (s.depth ? '<small>' + esc(s.path) + '</small>' : '') +
    '<div class="bar"><h2>' +
    esc(v.name) +
    ' <small>v' +
    s.versions.length +
    '</small></h2><div class="end">' +
    button('child', '＋ 创建子技能', '', 'primary') +
    button('edit', '编辑') +
    button('copy', '复制') +
    button('toggle', s.disabled ? '启用' : '停用') +
    '</div></div>' +
    (v.goal ? '<p class="desc">' + esc(v.goal) + '</p>' : '') +
    (s.disabled
      ? '<p class="info">仅此技能暂停学习和新选择，子技能独立使用。已提交的待办保留原有版本。</p>'
      : '') +
    '<div class="tabs">' +
    Object.entries({
      samples: '样片学习 ' + s.samples.length,
      rules: '创作经验 ' + v.rules.length,
      review: '灵感 ' + s.candidates.length,
      versions: '成长记录',
    })
      .map(([id, label]) => button('tab', label, id, tab === id ? 'active' : ''))
      .join('') +
    '</div>' +
    { samples: samples, rules: rules, review: review, versions: versions }[tab](s, v) +
    '</article>';
}
function learningGuide(s) {
  if (s.disabled) return '';
  const count = s.samples.filter((a) => a.state === 'pending').length;
  const steps = [];
  if (count)
    steps.push(
      '<strong>' +
        count +
        ' 条样片等待分析</strong><p>把这句话发给当前助手，才会开始分析。</p><p>「' +
        esc(learnMessage(s)) +
        '」</p>' +
        button('copyLearn', '复制学习指令') +
        '<p>助手完成后经验自动生效，点击「刷新结果」查看。</p>',
    );
  const v = live(s);
  if (v.reason.startsWith('学习 '))
    steps.push(
      '<p><strong>' +
        esc(v.reason) +
        ' · v' +
        s.versions.length +
        ' 已生效</strong></p>' +
        button('tab', '查看经验', 'rules') +
        ' ' +
        button('restore', '撤销本次学习', s.versions.length - 1),
    );
  if (count || s.candidates.length || live(s).rules.length)
    steps.push(
      '<p>使用时进入 <a href="/tasks">剪辑任务</a>，打开项目，在「创作技能」选择「' +
        esc(s.path) +
        '」。仅用于本次任务。</p>',
    );
  return steps.length ? '<section class="info">' + steps.join('') + '</section>' : '';
}
const learnMessage = (s) => '学习样片，技能是「' + s.path + '」';
function dropBox(action) {
  return (
    '<button type="button" class="dropBox" ' +
    action +
    '><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V3m-5 5 5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4"/></svg><strong>拖入视频或文件夹</strong><small>或点击选择视频 · 支持分批添加</small></button>'
  );
}
function samples(s) {
  return (
    '<div class="bar"><p>MP4、MOV、WebM，每条不超过 1 GB</p><div class="end">' +
    button('refresh', '刷新结果') +
    (s.disabled ? '' : button('upload', '＋ 批量添加样片', '', 'primary')) +
    '</div></div>' +
    (s.disabled ? '' : dropBox('data-act="upload"')) +
    learningGuide(s) +
    (!s.samples.length
      ? '<section><h3>不知道学什么也可以开始</h3><p>选一条或多条样片，助手会比较开头、镜头和节奏，提炼值得借鉴的做法。</p></section>'
      : '') +
    s.samples
      .slice()
      .reverse()
      .map(
        (a) =>
          '<section class="row"><video controls preload="metadata" src="/api/skills?id=' +
          s.id +
          '&sample=' +
          a.id +
          '"></video><div><strong>' +
          esc(a.name) +
          '</strong><p>' +
          esc(a.focus) +
          '</p><small>' +
          Math.round(a.duration) +
          ' 秒 · ' +
          { pending: '等待助手分析', done: '已分析', cancelled: '已取消' }[a.state] +
          '</small>' +
          (a.analysis ? '<p>' + esc(a.analysis) + '</p>' : '') +
          '</div>' +
          (a.state === 'pending' ? button('cancelSample', '取消分析', a.id) : '') +
          '</section>',
      )
      .join('')
  );
}
function rules(s, v) {
  return (
    '<div class="bar"><p>仅在选用这个技能时提供给助手。</p>' +
    button('suggest', '记录经验') +
    '</div>' +
    (!v.rules.length ? '<section>还没有生效经验。可以添加样片让助手学习，或手动记录。</section>' : '') +
    v.rules
      .map(
        (r) =>
          '<div class="row"><div>' +
          esc(r.text) +
          '<br><small>' +
          esc(r.source) +
          (r.range ? ' · ' + esc(r.range.join('–')) + ' 秒' : '') +
          (r.handling ? '<br>操作观察 ' + esc([r.handling.contact,r.handling.movement,r.handling.finish].join(' → ')) : '') +
          (r.observed ? '<br>' + esc([r.observed,r.intent,r.applies,r.vary,r.avoid].join(' · ')) +
            '<br>生成 ' + esc(r.generate) + ' · 剪辑 ' + esc(r.edit) + '<br>检查 ' + esc(r.test) + ' · 纠错 ' + esc(r.fix) : '') +
          '</small></div>' +
          button('remove', '停用', r.id) +
          '</div>',
      )
      .join('') +
    '<section class="info">试用方法：打开<a href="/tasks"><u>剪辑任务</u></a>，进入创作空间，点击「创作技能」选用本技能。</section>'
  );
}
function review(s) {
  return (
    '<div class="bar"><p>只采纳适合反复使用的做法。单条视频的要求留在项目里。</p>' +
    button('suggest', '记录经验') +
    '</div>' +
    (!s.candidates.length ? '<section>暂无备选灵感。</section>' : '') +
    s.candidates
      .map(
        (r) =>
          '<div class="row"><div>' +
          esc(r.text) +
          '<br><small>' +
          esc(r.source) +
          (r.range ? ' · ' + esc(r.range.join('–')) + ' 秒' : '') +
          (r.handling ? '<br>操作观察 ' + esc([r.handling.contact,r.handling.movement,r.handling.finish].join(' → ')) : '') +
          (r.observed ? '<br>' + esc([r.observed,r.intent,r.applies,r.vary,r.avoid].join(' · ')) +
            '<br>生成 ' + esc(r.generate) + ' · 剪辑 ' + esc(r.edit) + '<br>检查 ' + esc(r.test) + ' · 纠错 ' + esc(r.fix) : '') +
          '</small></div>' +
          button('dismiss', '忽略', r.id) +
          button('accept', '使用灵感', r.id, 'primary') +
          '</div>',
      )
      .join('')
  );
}
function versions(s) {
  return (
    '<p>恢复会新增一个版本，保留已有样片和备选灵感。</p>' +
    s.versions
      .map(
        (v, i) =>
          '<div class="row"><div><strong>v' +
          (i + 1) +
          ' · ' +
          esc(v.reason) +
          '</strong>　<small>' +
          date(v.at) +
          '</small><details><summary>' +
          esc(v.name) +
          ' · ' +
          v.rules.length +
          ' 条经验</summary>' +
          (v.goal ? '<p>' + esc(v.goal) + '</p>' : '') +
          v.rules.map((r) => '<p>• ' + esc(r.text) + '</p>').join('') +
          '</details></div>' +
          (i === s.versions.length - 1 ? '当前版本' : button('restore', '恢复此版', i + 1)) +
          '</div>',
      )
      .reverse()
      .join('')
  );
}
function open(title, html, save, fn) {
  $('#title').textContent = title;
  $('#fields').inert = false;
  $('#fields').innerHTML = html;
  $('#save').textContent = save;
  $('#error').textContent = '';
  submit = fn;
  modal.showModal();
}
const area = (label, name, value = '', limit = 500, placeholder = '') =>
  '<label>' +
  label +
  '<textarea name="' +
  name +
  '" rows="4" ' +
  (name === 'goal' || name === 'focus' ? '' : 'required ') +
  'maxlength="' +
  limit +
  '" placeholder="' +
  placeholder +
  '">' +
  esc(value) +
  '</textarea></label>';
async function act(action, key) {
  const s = selected,
    v = s && live(s);
  const send = async (extra = {}, next = tab) => {
    const result = await api({ id: s?.id, revision: s?.revision, action, ...extra });
    tab = next;
    await load(result.id);
  };
  switch (action) {
    case 'close':
      return modal.close();
    case 'copyLearn':
      try {
        await navigator.clipboard.writeText(learnMessage(s));
        $('#status').textContent = '已复制，请粘贴到助手对话中发送。';
      } catch {
        $('#status').textContent = '请手动复制页面上的学习指令。';
      }
      return;
    case 'refresh':
      return load();
    case 'select':
      tab = 'samples';
      return load(key);
    case 'tab':
      tab = key;
      return load();
    case 'child':
    case 'edit':
    case 'create':
    case 'copy': {
      const copy = action === 'copy',
        child = action === 'child',
        blank = action === 'create' || child;
      const parentId = child ? s.id : blank ? '' : s.parentId;
      const placement = child
        ? '<p>上级技能 · ' + esc(s.path) + '</p>'
        : '<label>上级技能<select name="parentId"><option value="">无（顶级技能）</option>' +
          all
            .filter((a) => action !== 'edit' || (a !== s && !a.path.startsWith(s.path + ' › ')))
            .map(
              (a) =>
                '<option value="' +
                a.id +
                '" ' +
                (a.id === parentId ? 'selected' : '') +
                '>' +
                esc(a.path) +
                '</option>',
            )
            .join('') +
          '</select></label>';
      return open(
        child ? '创建子技能' : blank ? '创建技能' : copy ? '复制技能' : '编辑技能',
        placement +
          '<label>技能名称<input required maxlength="40" name="name" placeholder="例如，菲律宾家居带货" value="' +
          esc(blank ? '' : v.name + (copy ? ' 副本' : '')) +
          '"></label>' +
          area('补充要求（选填）', 'goal', blank ? '' : v.goal, 800, '例如，面向菲律宾用户，拍摄时不露脸') +
          (child && v.rules.length
            ? '<label><input type="checkbox" name="copyRules"> 复制上级已生效的 ' +
              v.rules.length +
              ' 条经验</label>'
            : '') +
          (blank ? '<p>每个技能单独学习，经验不会自动同步。</p>' : '') +
          (copy ? '<p>复制定位和当前生效经验，不带入样片和备选灵感。</p>' : ''),
        blank ? '创建技能' : '保存',
        (f) =>
          send(
            {
              action: child ? 'create' : action,
              parentId: child ? s.id : f.get('parentId'),
              copyRules: f.has('copyRules'),
              parentRevision: s?.revision,
              name: f.get('name'),
              goal: f.get('goal'),
            },
            'samples',
          ),
      );
    }
    case 'suggest':
      return open('记录经验', area('哪种做法值得保留？', 'text'), '保存并生效', (f) =>
        send({ rules: [f.get('text')] }, 'rules'),
      );
    case 'accept':
      return open(
        '使用灵感',
        area('可以修改后再采纳', 'text', s.candidates.find((r) => r.id === key).text),
        '采纳并生效',
        (f) => send({ rule: key, text: f.get('text') }),
      );
    case 'restore':
      return open('恢复到 v' + key, '<p>当前定位和生效经验将切换到所选版本。</p>', '确认恢复', () =>
        send({ version: Number(key) }),
      );
    case 'upload': {
      const files = [];
      open(
        '批量添加样片',
        '<p>可多选，也可以分几次添加。文件夹包含子目录，仅加入 MP4、MOV、WebM，每条不超过 1 GB。</p>' +
          dropBox('id="pickFiles"') +
          '<button type="button" id="pickFolder">选择文件夹</button>' +
          '<input hidden style="display:none" type="file" multiple id="videos" accept=".mov,.mp4,.webm"><input hidden style="display:none" type="file" multiple webkitdirectory id="folder">' +
          '<p id="total" aria-live="polite"></p><div id="queue" style="max-height:180px;overflow:auto"></div>' +
          '<p>不知道学什么？留空即可。添加后对助手说「学习样片」，助手会找出亮点，对比多条样片，可复用的经验自动生效。</p>' +
          area('学习重点（选填）', 'focus', '', 300, '例如，只看产品演示时的手部动作'),
        '加入学习',
        async (f) => {
          if (!files.length) throw Error('请先选择视频或文件夹');
          $('#fields').inert = true;
          for (const [index, file] of files.entries()) {
            $('#save').textContent = '添加中 ' + (index + 1) + ' / ' + files.length;
            const params = new URLSearchParams({
              upload: 1,
              id: s.id,
              revision: selected.revision,
              name: file.name,
              focus: f.get('focus'),
            });
            try {
              selected = await api(file, '?' + params);
            } catch (e) {
              modal.close();
              await load(s.id);
              throw Error(
                '已添加 ' +
                  index +
                  ' 条，' +
                  file.name +
                  ' 未加入。' +
                  e.message +
                  '。请仅重选未完成的样片。',
              );
            }
          }
          await load(s.id);
        },
      );
      const renderQueue = (skipped = 0) => {
        $('#total').textContent =
          '已选 ' +
          files.length +
          ' 条' +
          (skipped ? '，本次跳过 ' + skipped + ' 个重复、空白、超大或格式不支持的文件' : '');
        $('#save').textContent = files.length ? '加入学习（' + files.length + '）' : '加入学习';
        $('#queue').innerHTML = files
          .map(
            (file, i) =>
              '<div class="bar"><span style="overflow-wrap:anywhere">' +
              esc(file.webkitRelativePath || file.name) +
              '</span><button type="button" data-remove="' +
              i +
              '">移除</button></div>',
          )
          .join('');
      };
      $('#queue').onclick = (e) => {
        const index = e.target.dataset.remove;
        if (index !== undefined) {
          files.splice(Number(index), 1);
          renderQueue();
        }
      };
      const appendFiles = (incoming) => {
        let skipped = 0;
        for (const file of incoming) {
          if (
            !/\.(mov|mp4|webm)$/i.test(file.name) ||
            !file.size ||
            file.size > 1024 ** 3 ||
            files.some(
              (a) => a.name === file.name && a.size === file.size && a.lastModified === file.lastModified,
            )
          ) {
            skipped++;
            continue;
          }
          files.push(file);
        }

        $('#error').textContent = '';
        renderQueue(skipped);
      };
      $('#pickFiles').addEventListener('samples', (event) => appendFiles(event.detail));
      for (const [buttonId, inputId] of [
        ['#pickFiles', '#videos'],
        ['#pickFolder', '#folder'],
      ]) {
        const picker = $(inputId);
        if (inputId === '#folder' && !('webkitdirectory' in picker)) $(buttonId).hidden = true;
        $(buttonId).onclick = () => picker.click();
        picker.onchange = () => {
          appendFiles(picker.files);
          picker.value = '';
        };
      }
      renderQueue();
      return;
    }
    case 'cancelSample':
      return send({ sample: key });
    default:
      return send({ rule: key });
  }
}
async function run(fn) {
  if (busy) return;
  busy = true;
  $('#status').textContent = '';
  $('#error').textContent = '';
  $('#save').disabled = true;
  try {
    await fn();
  } catch (e) {
    $(modal.open ? '#error' : '#status').textContent = e.message;
  } finally {
    busy = false;
    $('#save').disabled = false;
  }
}
async function readDrop(items) {
  const results = [];
  async function visit(entry) {
    if (entry.isFile) {
      results.push(await new Promise((resolve, reject) => entry.file(resolve, reject)));
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      while (true) {
        const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
        if (!batch.length) break;
        for (const child of batch) await visit(child);
      }
    } else if (entry.name) results.push(entry);
  }
  for (const item of items) if (item) await visit(item);
  return results;
}
document.addEventListener('dragover', (event) => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  const box = event.target.closest('.dropBox');
  event.dataTransfer.dropEffect = box && !busy ? 'copy' : 'none';
  if (!busy) box?.classList.add('over');
});
document.addEventListener('dragleave', (event) => event.target.closest('.dropBox')?.classList.remove('over'));
document.addEventListener('drop', (event) => {
  const data = event.dataTransfer;
  if (!data.types.includes('Files')) return;
  event.preventDefault();
  const box = event.target.closest('.dropBox');
  box?.classList.remove('over');
  if (!box || busy) return;
  const entries = Array.from(data.items || [])
    .filter((item) => item.kind === 'file')
    .map((item) => item.webkitGetAsEntry?.() || item.getAsFile());
  const inputs = entries.length ? entries : Array.from(data.files);
  run(async () => {
    if (!modal.open) await act('upload');
    $('#total').textContent = '正在读取文件…';
    try {
      const files = await readDrop(inputs);
      if (!files.length) throw Error();
      $('#pickFiles').dispatchEvent(new CustomEvent('samples', { detail: files }));
    } catch {
      $('#total').textContent = '';
      throw Error('未能读取拖入的内容，请检查文件权限或点击选择视频、文件夹。');
    }
  });
});
document.addEventListener('click', (event) => {
  const b = event.target.closest('[data-act]');
  if (b) run(() => act(b.dataset.act, b.dataset.key));
});
modal.oncancel = (e) => {
  if (busy) e.preventDefault();
};
$('#editor').onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    await submit(new FormData(e.target));
    modal.close();
  });
};
run(() => load());
