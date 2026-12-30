import { checkUpdates, current, download, newer, pack, resultFile, stateDir } from './quickcut-releases.mjs';
import { atomic } from './shared-install.mjs';
import { setTimeout as wait } from 'node:timers/promises';
import { parts } from './release-files.mjs';
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { installed, read, register } from './shared-install.mjs';
import { projectRoot, workspaceService } from './workspace-service.mjs';

const [action = 'install', source] = process.argv.slice(2);
const workflow = join(projectRoot, '.workflow');
const store = join(workflow, 'upgrades');
const lock = join(workflow, 'upgrade.lock');
// Never replace the archive, index, generated media, product library or user templates.
const runtime = [...parts, 'web/node_modules'];
const manifest = (dir) => read(join(dir, 'web/package.json'));
function validate(dir) {
  const pkg = manifest(dir);
  if (
    pkg.name !== 'linktimes-quickcut' ||
    !/^\d+\.\d+\.\d+$/.test(pkg.version) ||
    !existsSync(join(dir, 'web/scripts/quickcut-install.mjs')) ||
    !existsSync(join(dir, 'web/scripts/workspace-open.mjs'))
  )
    throw Error('快剪发行包格式不正确');
  return pkg.version;
}
function npm(dir, ...args) {
  const options = {
    cwd: join(dir, 'web'),
    stdio: ['ignore', 2, 2],
    timeout: 600000,
    env: { ...process.env, QUICKCUT_USER_HOME: join(dir, '.workflow', 'check-home') },
  };
  if (process.env.npm_execpath) execFileSync(process.execPath, [process.env.npm_execpath, ...args], options);
  else execFileSync('npm', args, options);
}
function refresh() {
  // Reload the new version's registration code, even on rollback.
  return JSON.parse(
    execFileSync(process.execPath, [join(projectRoot, 'web/scripts/quickcut-install.mjs'), 'register'], {
      encoding: 'utf8',
    }),
  );
}
async function changeRelease(onlineDir) {
  if (installed()?.root !== projectRoot) throw Error('请在已注册的共享安装中操作');
  if (!onlineDir && (await workspaceService()).state === 'ready')
    throw Error('请先由 Agent 确认空闲并关闭当前快剪服务再升级');
  mkdirSync(store, { recursive: true });
  const incoming = onlineDir || (action === 'upgrade' ? realpathSync(resolve(source || '.')) : null);
  if (incoming) {
    const next = validate(incoming),
      current = validate(projectRoot);
    if (!newer(next, current)) throw Error('仅允许升级到更高版本');
  }
  const previous = join(store, 'previous.json');
  const candidate = incoming ? mkdtempSync(join(store, 'stage-')) : read(previous).backup;
  if (incoming) {
    for (const item of parts) {
      const to = join(candidate, item);
      mkdirSync(join(to, '..'), { recursive: true });
      cpSync(join(incoming, item), to, {
        recursive: true,
        filter: (file) => {
          if (lstatSync(file).isSymbolicLink()) throw Error('发行包不能含符号链接');
          return true;
        },
      });
    }
    npm(candidate, 'ci', '--no-audit', '--no-fund');
    npm(candidate, 'test');
  }
  validate(candidate);
  if (
    !readdirSync(store).some(
      (name) => name.startsWith(incoming ? 'stage-' : 'backup-') && join(store, name) === candidate,
    ) ||
    lstatSync(candidate).isSymbolicLink()
  )
    throw Error('升级目录无效');
  for (const item of runtime) {
    for (const base of [candidate, projectRoot]) {
      const path = join(base, item);
      if (realpathSync(path) !== path) throw Error('升级目标包含链接，请检查安装目录');
    }
  }
  if (onlineDir && process.send) {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('工作台未响应')), 15000);
      process.once('message', (reply) => {
        clearTimeout(timeout);
        if (reply === 'switch') resolve();
        else reject(Error('有剪辑或导出任务正在进行'));
      });
      process.send('prepared');
    });
    restart = true;
    for (let i = 0; i < 50; i++) {
      await wait(150);
      if ((await workspaceService()).state === 'free') break;
    }
  }
  mkdirSync(lock);
  const moves = [];
  function move(from, to) {
    mkdirSync(join(to, '..'), { recursive: true });
    renameSync(from, to);
    moves.push([to, from]);
  }
  try {
    if ((await workspaceService()).state === 'ready')
      throw Error('请先由 Agent 确认空闲并关闭当前快剪服务再升级');
    const { listProjects } = await import('./project-status.mjs');
    if (listProjects().some((p) => p.busy || ['editing', 'exporting'].includes(p.state)))
      throw Error('存在未完成的剪辑或导出');
    const backup = mkdtempSync(join(store, 'backup-'));
    for (const item of runtime) {
      move(join(projectRoot, item), join(backup, item));
      move(join(candidate, item), join(projectRoot, item));
    }
    const info = refresh();
    writeFileSync(previous + '.tmp', JSON.stringify({ backup }));
    renameSync(previous + '.tmp', previous);
    return { ...info, backup };
  } catch (error) {
    for (const [from, to] of moves.reverse()) renameSync(from, to);
    if (moves.length) refresh();
    throw error;
  } finally {
    rmSync(lock, { recursive: true });
  }
}
let restart = false;
async function online() {
  if (installed()?.root !== projectRoot) throw Error('请在共享安装中升级');
  const release = await checkUpdates(true);
  if (release.status !== 'available') {
    if (process.send || release.status === 'error' || release.status === 'incomplete')
      throw Error(release.message || '没有可验证的新版发行包');
    return release;
  }
  if (process.send && (source !== release.version || process.argv[4] !== release.digest))
    throw Error('发行包已变化，请重新确认');
  if (!process.send) {
    const service = await workspaceService();
    if (service.state === 'ready') {
      const response = await fetch(service.origin + '/api/updates', {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json', Origin: service.origin },
        body: JSON.stringify({ action: 'install', version: release.version, digest: release.digest }),
      });
      const answer = await response.json();
      if (response.status !== 202) throw Error(answer.error || '请检查工作台版本');
      return answer;
    }
  }
  mkdirSync(store, { recursive: true });
  const dir = mkdtempSync(join(store, 'download-'));
  try {
    await download(release, dir);
    const info = await changeRelease(dir);
    atomic(resultFile, JSON.stringify({ version: info.version, at: Date.now(), status: 'installed' }));
    return info;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
try {
  let result;
  if (action === 'check') result = await checkUpdates(true);
  else if (action === 'pack') result = pack(projectRoot, resolve(source || 'output/releases'));
  else if (action === 'online' || (action === 'upgrade' && !source)) result = await online();
  else if (action === 'status') result = installed() || { installed: false };
  else if (action === 'upgrade' || action === 'rollback') result = await changeRelease();
  else if (action === 'install' || action === 'register') {
    validate(projectRoot);
    if (action === 'install' && !existsSync(join(projectRoot, 'web/node_modules/openfilm/package.json')))
      npm(projectRoot, 'ci', '--no-audit', '--no-fund');
    result = register();
  } else throw Error('未知安装操作');
  console.log(JSON.stringify(result));
} catch (error) {
  if (action === 'online' && process.send !== undefined) {
    mkdirSync(stateDir, { recursive: true });
    atomic(
      resultFile,
      JSON.stringify({
        status: 'failed',
        version: source,
        at: Date.now(),
        message: error.message.startsWith('Command failed')
          ? '安装依赖或测试未通过，保留原版本'
          : error.message.slice(0, 140),
      }),
    );
  }
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (restart)
    execFileSync(process.execPath, [join(projectRoot, 'web/scripts/workspace-open.mjs'), '--json'], {
      cwd: projectRoot,
      timeout: 30000,
    });
}
