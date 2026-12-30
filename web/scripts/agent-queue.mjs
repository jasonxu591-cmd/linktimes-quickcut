import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { archive, webRoot } from './project-status.mjs';
import { digest } from './workspace-model.mjs';

// One project has a single editable plan, including when it has several preview versions.
const observers = new Set();
let db;
const labels = {
  replenish:'挖掘新购买动机',audience:'消费者与传播评估',completeIdeas:'补全入围脚本',feasibility:'可行性试验',editorial:'独立脚本评审',rewrite:'按退回意见修订',
  alignment:'实测配音与画面对齐',
  comparison:'成片对比与复审',
  batch:'批量创作',
  reserved: '下一次创作',
  consult: '技能试评',
  created: '分析项目需求',
  brief: '分析新需求',
  materials: '分析素材与用途',
  concepts: '根据产品和使用情境设计创意',
  storyboard: '设计分镜',
  pictures: '准备画面方案',
  production: '核对制作条件',
};
export function store() {
  if (!db) {
    const directory = join(webRoot, '..', '.workflow', 'agent', digest(archive));
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    db = new DatabaseSync(join(directory, 'tasks.sqlite'));
    db.exec(`PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY, version TEXT, token TEXT, task TEXT, kind TEXT,
        state TEXT, due INTEGER, lease TEXT, expires INTEGER, message TEXT, at INTEGER
      ); CREATE TABLE IF NOT EXISTS product_notes(project TEXT PRIMARY KEY, product TEXT, at INTEGER, body TEXT);
      CREATE INDEX IF NOT EXISTS product_match ON product_notes(product,at);
      CREATE TABLE IF NOT EXISTS skill_uses(task TEXT PRIMARY KEY, project TEXT, body TEXT, at INTEGER)`);
  }
  return db;
}
export function enqueue(id, version, token, kind, delay = 1500) {
  const now = Date.now();
  const sql = store(),
    task = randomUUID();
  sql.exec('SAVEPOINT queue_insert');
  try {
    const prev = taskFor(id);
    const carry =
      kind !== 'consult' &&
      prev?.version === version &&
      (['reserved', 'pending'].includes(prev.state)||kind==='concepts'&&prev.state==='done'&&prev.token===token) &&
      prev.kind !== 'consult' &&
      skillFor(prev.task).creativeSkill;
    sql
      .prepare("INSERT OR REPLACE INTO tasks VALUES (?,?,?,?,?,'pending',?,NULL,NULL,'',?)")
      .run(id, version, token, task, kind, now + delay, now);
    if (carry?.quick||kind==='concepts'&&carry)
      sql
        .prepare('UPDATE skill_uses SET task=?,body=? WHERE task=?')
        .run(task, JSON.stringify({ ...carry, stage: labels[kind] }), prev.task);
    sql.exec('RELEASE queue_insert');
  } catch (e) {
    sql.exec('ROLLBACK TO queue_insert; RELEASE queue_insert');
    throw e;
  }
}
export function pendingComparison(){
  return store().prepare("SELECT id,version FROM tasks WHERE kind IN ('concepts','replenish','audience','alignment','batch','comparison','editorial','rewrite','feasibility','completeIdeas') AND state='pending' AND due<=? ORDER BY at LIMIT 1").get(Date.now());
}
export function cancelTask(id) {
  store().prepare('DELETE FROM tasks WHERE id=?').run(id);
}
export function observe(id) {
  const listener = { id };
  observers.add(listener);
  return () => observers.delete(listener);
}
export function taskFor(id) {
  const row = store().prepare('SELECT * FROM tasks WHERE id=?').get(id);
  if (row?.state === 'running' && row.expires <= Date.now()) {
    store()
      .prepare(
        "UPDATE tasks SET state='manual',lease=NULL,message='连接超时' WHERE id=? AND lease=? AND expires<=?",
      )
      .run(id, row.lease, Date.now());
    return store().prepare('SELECT * FROM tasks WHERE id=?').get(id);
  }
  return row;
}
export function taskView(id, token) {
  const row = taskFor(id);
  if (!row || row.token !== token) return null;
  const automatic = row.state === 'pending' && [...observers].some((o) => !o.id || o.id === id);
  const selection = skillFor(row.task);
  if (row.state === 'done' && selection.creativeSkill) {
    const { name, version } = selection.creativeSkill;
    selection.creativeSkill = { name, version };
  }
  return {
    task: row.task,
    ...selection,
    state: row.state,
    kind: row.kind,
    label: labels[row.kind],
    automatic,
    message: row.message,
    at: row.at,
  };
}
export function claim(row, automatic) {
  const lease = randomUUID(),
    expires = Date.now() + (automatic ? 90000 : 900000);
  const result = store()
    .prepare("UPDATE tasks SET state='running',lease=?,expires=?,message='' WHERE task=? AND state=?")
    .run(lease, expires, row.task, row.state);
  if (result.changes)
    return {
      id: row.id,
      version: row.version,
      token: row.token,
      kind: row.kind,
      label: labels[row.kind],
      ...skillFor(row.task),
      task: row.task,
      lease,
      expires,
    };
}
export function owned(input) {
  const row = taskFor(input.id);
  if (!row || row.state !== 'running' || row.task !== input.task || row.lease !== input.lease || !input.lease)
    throw Object.assign(Error('待办已变更或领取已过期，请重新读取'), { status: 409 });
  return row;
}
export function renew(row) {
  const expires = Date.now() + 900000;
  store().prepare('UPDATE tasks SET expires=? WHERE task=? AND lease=?').run(expires, row.task, row.lease);
  return expires;
}
export function finish(row, token, message, failed = false) {
  const result = store()
    .prepare(
      'UPDATE tasks SET state=?,token=?,message=?,lease=NULL,expires=NULL,at=? WHERE task=? AND lease=?',
    )
    .run(failed ? 'manual' : 'done', token, message, Date.now(), row.task, row.lease);
  if (!result.changes) throw Object.assign(Error('待办已更新'), { status: 409 });
}

// Only the current ticket can consume the selection. A new ticket gets a new UUID.
function skillFor(task) {
  const row = store().prepare('SELECT body FROM skill_uses WHERE task=?').get(task);
  return row ? { creativeSkill: JSON.parse(row.body) } : {};
}
export function skillHistory(id) {
  return store()
    .prepare('SELECT body,at FROM skill_uses WHERE project=? ORDER BY at DESC LIMIT 20')
    .all(id)
    .map(({ body, at }) => {
      const { name, version, stage } = JSON.parse(body);
      return { at, name, version, stage };
    });
}
export function chooseSkill(id, version, token, expected, skill, note = '', quick = false) {
  const sql = store();
  sql.exec('BEGIN IMMEDIATE');
  try {
    let row = taskFor(id);
    if (row?.state === 'running' || (row?.token === token ? row.task : null) !== (expected ?? null))
      throw Object.assign(Error('待办已被领取或发生变化，请重新选择'), { status: 409 });
    if (typeof note !== 'string' || note.length > 500) throw Error('本次要求限 500 字');
    if (!row || row.token !== token || row.state === 'done') {
      if (!skill) throw Error('请先选择技能');
      if (quick) {
        sql
          .prepare("INSERT OR REPLACE INTO tasks VALUES (?,?,?,?,'reserved','reserved',0,NULL,NULL,?,?)")
          .run(id, version, token, randomUUID(), row?.token === token ? row.message : '', Date.now());
      } else enqueue(id, version, token, 'consult', 0);
      row = taskFor(id);
    }
    if (row.version !== version) throw Error('请回到当前待办对应的工程');
    if (!skill) {
      sql.prepare('DELETE FROM skill_uses WHERE task=?').run(row.task);
      if (row.kind === 'consult') cancelTask(id);
      if (row.state === 'reserved') {
        if (row.message) sql.prepare("UPDATE tasks SET state='done' WHERE id=?").run(id);
        else cancelTask(id);
      }
    } else {
      const body = JSON.stringify({
        ...skill,
        quick: quick || row.state === 'reserved',
        note: note.trim(),
        stage: labels[row.kind],
      });
      sql.prepare('INSERT OR REPLACE INTO skill_uses VALUES (?,?,?,?)').run(row.task, id, body, Date.now());
    }
    sql.exec('COMMIT');
  } catch (e) {
    sql.exec('ROLLBACK');
    throw e;
  }
}
