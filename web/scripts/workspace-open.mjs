import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { installed, register } from './shared-install.mjs';
import { projectRoot, probe, workspaceService } from './workspace-service.mjs';

const json = process.argv.slice(2).includes('--json');
try {
  if (existsSync(join(projectRoot, '.workflow', 'upgrade.lock'))) throw Error('快剪正在切换版本，请稍后重试');
  const { origin, port, state } = await workspaceService();
  if (state === 'free') {
    const child = spawn(process.execPath, [fileURLToPath(new URL('./dashboard.mjs', import.meta.url))], {
      cwd: fileURLToPath(new URL('../', import.meta.url)),
      env: { ...process.env, LINKTIMES_QUICKCUT_PORT: String(port) },
      detached: true,
      stdio: 'ignore',
    });
    let failure;
    child.once('error', (error) => {
      failure = error;
    });
    child.unref();
    const deadline = Date.now() + 15000;
    while ((await probe(origin)) !== 'ready') {
      if (failure) throw failure;
      if (child.exitCode !== null || child.signalCode || Date.now() >= deadline)
        throw Error('快剪工作台未就绪，请检查运行环境和端口');
      await delay(150);
    }
  }
  const url = origin + '/tasks';
  const info = { url, api: origin + '/api/workspace', reused: state === 'ready' };
  if (!process.env.WORKFLOW_ARCHIVE) {
    try {
      const shared = installed();
      if (!shared || shared.root === projectRoot) {
        const { conflicts } = register();
        if (conflicts.length) info.registrationWarnings = conflicts;
      } else info.registrationWarning = '当前为独立副本，已保留原共享安装';
    } catch (error) {
      info.registrationWarning = error.message;
    }
  }
  if (process.argv.includes('--resume')) {
    const response = await fetch(info.api + '?action=resume', { redirect: 'error' });
    if (!response.ok) throw Error('当前工作台需要重启以支持进度恢复');
    info.resume = await response.json();
    if (info.resume.available) info.url = origin + info.resume.path;
  }
  console.log(json ? JSON.stringify(info) : info.url);
} catch (error) {
  if (json) console.log(JSON.stringify({ error: error.message }));
  else console.error(error.message);
  process.exitCode = 1;
}
