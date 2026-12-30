// Persist navigation only. A checkpoint never grants an edit or replaces a live selection.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { archive, archivedProject, listProjects, projectIsBusy, webRoot } from './project-status.mjs';
import { confirmed, digest, signatures } from './workspace-model.mjs';

const directory = join(webRoot, '..', '.workflow', 'resume', digest(archive));
const key = (id, version) => join(directory, digest([id, version]) + '.json');
function read(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}
function write(file, value) {
  const tmp = file + '.' + randomUUID();
  writeFileSync(tmp, JSON.stringify(value), { flag: 'wx', mode: 0o600 });
  renameSync(tmp, file);
}
export function remember(...args) {
  try {
    save(...args);
  } catch (error) {
    console.warn('无法记录恢复位置', error.code);
  }
}
function save(id, version, token, position) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const { page, t, at = Date.now() } = position;
  const index = page === 'shots' ? position.indices?.[0] : undefined;
  const last = { id, version, at };
  write(key(id, version), { ...last, page, token, index, t });
  write(key(id, null), last);
  write(key(null, null), last);
}

export function rememberTask(id) {
  if (!archivedProject(id)) return;
  try {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const last = read(key(id, null));
    const version = last?.version || '';
    const position = read(key(id, version));
    if (position) write(key(id, version), { ...position, token: null });
    write(key(null, null), { id, version: last?.version || '', at: Date.now() });
  } catch (error) {
    console.warn('无法记录任务位置', error.code);
  }
}

export function lastProject() {
  return read(key(null, null));
}
export function resume(id, version, snapshot) {
  const last = read(key(id || null, null));
  id ||= last?.id;
  if (!id || !archivedProject(id)) return { available: false, reason: '没有可恢复的项目，请从剪辑任务选择' };
  version ??= last?.version || '';
  const saved = read(key(id, version));
  const { plan, config, token, film } = snapshot(id, version);
  if (version && !film) return { available: false, reason: '原工程版本已移走，请重新选择' };
  const task = listProjects().find((p) => p.id === id);
  const approved = Object.fromEntries(Object.keys(signatures(plan)).map((k) => [k, confirmed(plan, k)]));
  const same = saved?.token === token;
  const page = same ? saved.page : undefined;
  const query = new URLSearchParams({ id, version, resume: '1' });
  if (page) query.set('page', page);
  const work = plan.workspace;
  return {
    available: true,
    id,
    version,
    title: config.title || id.slice(9),
    page,
    path: '/workspace?' + query,
    at: saved?.at,
    changed: !!saved && !same,
    index: same ? saved.index : undefined,
    t: same ? saved.t : undefined,
    revision: plan.revision,
    state: task?.state,
    stage: task?.stage,
    busy: projectIsBusy(id),
    approved,
    route: work.route || config.kind,
    shots: plan.shots.length,
    assets: plan.assets.length,
    pendingMatch: plan.agent?.state === 'pending',
    latest: work.log?.at(-1)?.stage,
  };
}
