import { fork } from 'node:child_process';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { installed, read } from './shared-install.mjs';
import { checkUpdates, current, resultFile } from './quickcut-releases.mjs';
import { projectRoot } from './workspace-service.mjs';

let worker;
const enabled = () => !process.env.WORKFLOW_ARCHIVE && installed()?.root === projectRoot;
export function scheduleUpdates() {
  if (process.env.WORKFLOW_ARCHIVE) return;
  const check = () => {
    try {
      if (enabled()) void checkUpdates().catch(() => {});
    } catch {}
  };
  check();
  setInterval(check, 3600000).unref();
}
export async function updateApi(req, res, { origin, send, readJson, busy, stop }) {
  if (req.headers['sec-fetch-site'] === 'cross-site' || (req.headers.origin && req.headers.origin !== origin))
    return send(res, 403, { error: '仅允许本机工作台访问' });
  if (!enabled()) return send(res, 200, { status: 'disabled', current });
  const post = req.method === 'POST';
  if (post && req.headers.origin !== origin) return send(res, 403, { error: '请从本机工作台操作' });
  if (!post && req.method !== 'GET') return send(res, 405, { error: '不支持该操作' });
  const input = post ? await readJson(req, 1024) : {};
  if (worker)
    return send(res, post ? 409 : 200, {
      current,
      status: 'installing',
      error: post ? '已有更新正在进行' : undefined,
    });
  const update = await checkUpdates(post && input.action === 'check');
  if (!post || input.action === 'check') {
    let last;
    if (existsSync(resultFile)) {
      try {
        last = read(resultFile);
      } catch {}
    }
    return send(res, 200, { ...update, last });
  }
  if (
    input.action !== 'install' ||
    update.status !== 'available' ||
    update.version !== input.version ||
    input.digest !== update.digest
  )
    return send(res, 409, { error: '版本已变化或不可安装，请重新检查' });
  if (worker || busy()) return send(res, 409, { error: '有任务正在运行，请稍后再升级' });
  const child = fork(
    join(projectRoot, 'web/scripts/quickcut-install.mjs'),
    ['online', update.version, update.digest],
    {
      cwd: projectRoot,
      detached: true,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      env: { ...process.env, LINKTIMES_QUICKCUT_PORT: new URL(origin).port },
    },
  );
  worker = child;
  child.once('message', (message) => {
    if (message !== 'prepared') return;
    if (busy()) return child.send('busy');
    child.send('switch', (error) => {
      if (!error) stop();
    });
  });
  child.once('exit', () => {
    worker = null;
  });
  child.once('error', () => {
    worker = null;
  });
  return send(res, 202, { status: 'installing', version: update.version });
}
