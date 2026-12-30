import { lesson } from './creative-review.mjs';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { archive, webRoot } from './project-status.mjs';
import { check, digest } from './workspace-model.mjs';
import { importAsset, mediaFile } from './story-media.mjs';
import { streamVideoFile } from './delivery-preview.mjs';

export const skillDir = join(webRoot, '..', '.workflow', 'creative-skills', digest(archive));
let database;
function db() {
  if (!database) {
    mkdirSync(join(skillDir, '01-原素材'), { recursive: true, mode: 0o700 });
    database = new DatabaseSync(join(skillDir, 'library.sqlite'));
    database.exec(
      'PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS skills(id TEXT PRIMARY KEY, revision INTEGER, body TEXT)',
    );
  }
  return database;
}
const clean = (v, max = 500) => {
  check(typeof v === 'string' && v.trim() && v.trim().length <= max, '请填写有效内容，最多 ' + max + ' 字');
  return v.trim();
};
export function listSkills() {
  const rows = db()
    .prepare('SELECT body FROM skills ORDER BY rowid DESC')
    .all()
    .map((r) => JSON.parse(r.body));
  const groups = new Map();
  for (const row of rows) {
    const key = row.parentId || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const ordered = [];
  function visit(parentId, ancestors) {
    for (const row of groups.get(parentId) || []) {
      const path = [...ancestors, current(row).name];
      ordered.push({ ...row, path: path.join(' › '), depth: ancestors.length });
      visit(row.id, path);
    }
  }
  visit('', []);
  return ordered;
}
export function skill(id) {
  const row = db().prepare('SELECT body FROM skills WHERE id=?').get(clean(id, 64));
  check(row, '找不到创作技能');
  return JSON.parse(row.body);
}
export const current = (s) => s.versions.at(-1);
export function snapshotSkill(id, revision) {
  const s = skill(id);
  check(s.revision === revision && !s.disabled, '技能已变化或停用，请重新选择');
  const { goal, rules } = current(s);
  const name = listSkills().find((row) => row.id === id).path;
  return { id, name, goal, rules, version: s.versions.length };
}
function currentRules(base) {
  return base
    ? current(base).rules.map((r) => ({ ...r, id: randomUUID(), source: '复制自 ' + current(base).name }))
    : [];
}
export function updateSkill(input, uploaded) {
  const { action, id, revision } = input;
  const fresh = action === 'create' || action === 'copy';
  const inherit = action === 'create' && input.copyRules === true;
  const base = action === 'copy' ? skill(id) : inherit ? skill(input.parentId) : null;
  if (base) check(base.revision === (inherit ? input.parentRevision : revision), '技能已更新，请刷新');
  const s = fresh
    ? { id: randomUUID(), revision: 0, versions: [], samples: [], candidates: [], disabled: false }
    : skill(id);
  check(fresh || s.revision === revision, '技能已更新，请刷新后再操作');
  const v = current(s);
  function validatePosition(name) {
    const rows = listSkills();
    check(!name.includes('›'), '名称不能包含路径分隔符 ›');
    check(
      !rows.some(
        (o) => o.id !== s.id && (o.parentId || '') === (s.parentId || '') && current(o).name === name,
      ),
      '同一层级已有同名技能',
    );
    const byId = new Map(rows.map((o) => [o.id, o]));
    for (let key = s.parentId; key;) {
      check(key !== s.id, '不能移到自己或自己的子技能下');
      const parent = byId.get(key);
      check(parent, '找不到上级技能');
      key = parent.parentId;
    }
  }
  const publish = (value, reason) => {
    s.versions.push({ ...value, reason, at: Date.now() });
  };
  if (fresh || action === 'edit') {
    const name = clean(input.name, 40),
      rawGoal = input.goal ?? v?.goal ?? (action === 'copy' ? current(base).goal : ''),
      goal = typeof rawGoal === 'string' && !rawGoal.trim() ? '' : clean(rawGoal, 800);
    s.parentId = input.parentId ?? s.parentId ?? (action === 'copy' ? base.parentId : '') ?? '';
    check(typeof s.parentId === 'string');
    validatePosition(name);
    publish({ name, goal, rules: v?.rules || currentRules(base) }, fresh ? '创建技能' : '修改定位');
  } else if (action === 'toggle') s.disabled = !s.disabled;
  else if (action === 'upload' && uploaded) {
    check(!s.disabled, '技能已停用');
    s.samples.push({
      id: uploaded.id,
      name: uploaded.name,
      duration: uploaded.duration,
      focus: clean(
        input.focus?.trim() || '自主分析：结合技能方向，找出样片亮点、适用条件和局限，多条时对比共性与差异',
        300,
      ),
      state: 'pending',
    });
  } else if (action === 'cancelSample') {
    const sample = s.samples.find((a) => a.id === input.sample);
    check(sample?.state === 'pending');
    sample.state = 'cancelled';
  } else if (action === 'analysis' || action === 'suggest') {
    check(!s.disabled, '技能已停用');
    const added = [];
    const seen = new Set([...v.rules, ...s.candidates].map((r) => r.text));
    const collect = (items, source, target, sample) => {
      check(Array.isArray(items) && items.length <= 6);
      for (const value of items) {
        const record = lesson(value, sample);
        const { text } = record;
        if (seen.has(text)) continue;
        seen.add(text);
        target.push({ id: randomUUID(), source, ...record, at: Date.now() });
      }
    };
    let count = 0;
    if (action === 'analysis') {
      const batch = input.results ?? [input];
      check(Array.isArray(batch) && batch.length > 0);
      for (const result of batch) {
        const sample = s.samples.find((a) => a.id === result.sample);
        check(sample?.state === 'pending', '样片待办已变更');
        sample.analysis = clean(result.analysis, 2000);
        sample.state = 'done';
        collect(result.rules, sample.name, added, sample);
        collect(result.ideas ?? [], sample.name, s.candidates, sample);
      }
      count = batch.length;
    } else collect(input.rules, '手动记录', added);
    if (added.length)
      publish(
        { ...v, rules: [...v.rules, ...added] },
        count ? '学习 ' + count + ' 条样片，新增 ' + added.length + ' 条经验' : '手动记录经验',
      );
    else if (action !== 'analysis') throw Error('经验已存在或为空');
  } else if (action === 'accept' || action === 'dismiss') {
    const candidate = s.candidates.find((r) => r.id === input.rule);
    check(candidate);
    if (action === 'accept') {
      const text = clean(input.text);
      check(!v.rules.some((r) => r.text === text), '这条经验已经生效');
      publish({ ...v, rules: [...v.rules, { ...candidate, text }] }, '采纳经验');
    }
    s.candidates = s.candidates.filter((r) => r !== candidate);
  } else if (action === 'remove') {
    check(v.rules.some((r) => r.id === input.rule));
    publish({ ...v, rules: v.rules.filter((r) => r.id !== input.rule) }, '停用经验');
  } else if (action === 'restore') {
    check(Number.isInteger(input.version) && input.version > 0 && input.version < s.versions.length);
    const previous = s.versions[input.version - 1];
    validatePosition(previous.name);
    publish(previous, '恢复至 v' + input.version);
  } else throw Error('不支持的技能操作');
  s.revision++;
  const body = JSON.stringify(s);
  if (fresh) db().prepare('INSERT INTO skills VALUES(?,?,?)').run(s.id, s.revision, body);
  else
    check(
      db()
        .prepare('UPDATE skills SET revision=?,body=? WHERE id=? AND revision=?')
        .run(s.revision, body, s.id, revision).changes,
      '技能已更新，请刷新',
    );
  return s;
}

export async function skillsApi(req, res, url, { origin, send, readJson }) {
  res.setHeader('Cache-Control', 'no-store');
  if ((req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site')
    return send(res, 403, { error: '仅限本机工作台' });
  const q = url.searchParams;
  try {
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (q.has('sample')) {
        const sample = skill(q.get('id')).samples.find((a) => a.id === q.get('sample'));
        check(sample);
        if (await streamVideoFile(req, res, mediaFile(skillDir, sample.id))) return;
        return send(res, 404, { error: '样片不可用' });
      }
      if (q.has('choices'))
        return send(
          res,
          200,
          listSkills()
            .filter((s) => !s.disabled)
            .map((s) => ({
              id: s.id,
              revision: s.revision,
              version: s.versions.length,
              name: s.path,
              goal: current(s).goal,
              count: current(s).rules.length,
            })),
        );
      return send(res, 200, listSkills());
    }
    if (req.method !== 'POST' || req.headers.origin !== origin)
      return send(res, 403, { error: '操作来源无效' });
    if (q.has('upload')) {
      const id = q.get('id'),
        revision = Number(q.get('revision')),
        name = q.get('name');
      const target = skill(id);
      check(!target.disabled && target.revision === revision, '请刷新并确认技能已启用');
      check(/\.(mp4|mov|webm)$/i.test(name || ''), '请选择 MP4、MOV 或 WebM 视频');
      check(
        Number(req.headers['content-length']) > 0 && Number(req.headers['content-length']) <= 1024 ** 3,
        '请选择 1 GB 以内的样片',
      );
      const file = await importAsset(skillDir, name, req);
      try {
        return send(res, 200, updateSkill({ action: 'upload', id, revision, focus: q.get('focus') }, file));
      } catch (error) {
        rmSync(mediaFile(skillDir, file.id).path, { force: true });
        throw error;
      }
    }
    const input = await readJson(req);
    check(input.action !== 'analysis', '请通过本机助手提交样片分析');
    return send(res, 200, updateSkill(input));
  } catch (e) {
    return send(res, 400, { error: e.message });
  }
}
