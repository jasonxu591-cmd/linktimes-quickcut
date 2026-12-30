import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const limits = { timeout: 7_000, maxBuffer: 256 * 1024, windowsHide: true };
const knownCapabilities = new Set(['audio', 'image', 'video', 'erase', 'commerce-video']);
const text = value => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120) : '';

function installedCommands() {
  const home = homedir();
  const executable = process.platform === 'win32' ? 'linktimes.exe' : 'linktimes';
  const commands = [{ command: 'linktimes', prefix: [] }];
  const paths = [join(home, '.local', 'bin', executable), join(home, '.npm-global', 'bin', executable)];
  if (process.platform !== 'win32') paths.push('/opt/homebrew/bin/linktimes', '/usr/local/bin/linktimes');
  for (const command of paths) if (existsSync(command)) commands.push({ command, prefix: [] });
  if (process.platform === 'win32' && process.env.APPDATA) {
    const entry = join(process.env.APPDATA, 'npm', 'node_modules', 'linktimes-cli', 'bin', 'linktimes');
    if (existsSync(entry)) commands.push({ command: process.execPath, prefix: [entry] });
  }
  return commands;
}

function payload(stdout) {
  const result = JSON.parse(stdout);
  return result?.ok === true && result.data && typeof result.data === 'object' ? result.data : undefined;
}

function accountStatus(data, capabilities) {
  if (data?.expired === true) return { state: 'signed_out', reason: 'expired', ...capabilities };
  if (data?.loggedIn === false) return { state: 'signed_out', ...capabilities };
  if (data?.loggedIn !== true) return { state: 'unavailable' };
  if (data.tokenExpireAt != null) {
    const expiry = Date.parse(data.tokenExpireAt);
    if (!Number.isFinite(expiry)) return { state: 'unavailable' };
    if (expiry <= Date.now()) return { state: 'signed_out', reason: 'expired', ...capabilities };
  }
  const accountId = typeof data.accountUid === 'number' ? String(data.accountUid) : text(data.accountUid);
  return {
    state: 'signed_in', nickname: text(data.userName), workspace: text(data.orgName),
    ...(/^[\w-]{1,80}$/.test(accountId) ? { accountId } : {}), ...capabilities,
  };
}

/** Publish only explicit account fields; raw CLI output and login URLs stay local. */
export function createCliBridge({ run = promisify(execFile), spawnProcess = spawn, commands = installedCommands(),
  schedule = setTimeout, cancel = clearTimeout, loginTimeout = 310_000 } = {}) {
  let pendingStatus;
  let pendingLogin;
  let child;
  let login = { state: 'idle' };
  let stopLogin;

  async function discover() {
    let found = false;
    let unavailable = false;
    for (const entry of commands) {
      try {
        const { stdout } = await run(entry.command, [...entry.prefix, 'capabilities', '--json'], limits);
        found = true;
        const data = payload(stdout);
        if (data?.name !== 'linktimes-cli' || !Array.isArray(data.capabilities)) continue;
        const capabilities = [...new Set(data.capabilities.map(item => item?.name).filter(name => knownCapabilities.has(name)))];
        const version = /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(data.version ?? '') ? data.version : '';
        return { entry, capabilities: { capabilities, ...(version ? { version } : {}) } };
      } catch (error) {
        if (error.code !== 'ENOENT') {
          found = true;
          if (!Number.isInteger(error.code) && !(error instanceof SyntaxError)) unavailable = true;
        }
      }
    }
    return { state: unavailable ? 'unavailable' : found ? 'upgrade_required' : 'missing' };
  }

  async function checkStatus() {
    const detected = await discover();
    if (!detected.entry) return { state: detected.state };
    try {
      const { command, prefix } = detected.entry;
      const { stdout } = await run(command, [...prefix, 'auth', 'status', '--json'], limits);
      return accountStatus(payload(stdout), detected.capabilities);
    } catch {
      return { state: 'unavailable' };
    }
  }

  function readCliStatus() {
    pendingStatus ??= checkStatus().finally(() => { pendingStatus = undefined; });
    return pendingStatus;
  }

  function readLoginStatus() { return structuredClone(login); }

  async function launchLogin() {
    const detected = await discover();
    if (!detected.entry) {
      login = { state: 'failed', reason: detected.state, message: detected.state === 'missing'
        ? '尚未安装 Linktimes，请让 Agent 完成安装后重试。' : '请让 Agent 检查或升级 Linktimes 后重试。' };
      return readLoginStatus();
    }
    login = { state: 'waiting', message: '请在本机自动打开的账号中心页面完成登录。' };
    let output = '';
    let settled = false;
    let deadline;
    let forceStop;
    const finish = result => {
      if (settled) return;
      settled = true;
      cancel(deadline);
      login = result;
      stopLogin = undefined;
    };
    const terminate = () => {
      const processToStop = child;
      processToStop?.kill('SIGTERM');
      forceStop = schedule(() => processToStop?.kill('SIGKILL'), 1_000);
      forceStop?.unref?.();
    };
    try {
      const { command, prefix } = detected.entry;
      child = spawnProcess(command, [...prefix, 'auth', 'login', '--json'], {
        windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      });
      child.stdout.setEncoding?.('utf8');
      child.stdout.on('data', chunk => {
        if (settled) return;
        output += chunk.toString();
        if (output.length > limits.maxBuffer) {
          finish({ state: 'failed', message: '登录返回异常，请重试或让 Agent 检查 Linktimes。' });
          terminate();
        }
      });
      // The CLI opens its one-use login link itself. Never send stderr to the dashboard.
      child.stderr.on('data', () => {});
      child.once('error', () => {
        finish({ state: 'failed', message: '无法启动 Linktimes 登录，请让 Agent 检查安装。' });
      });
      child.once('close', code => {
        cancel(forceStop);
        child = undefined;
        if (settled) return;
        if (code === 7) return finish({ state: 'timed_out', message: '登录等待超时，请重新连接 Linktimes。' });
        if (code !== 0) return finish({ state: 'failed', message: '登录未完成，请重试；账号中心页面只需打开一次。' });
        try {
          const status = accountStatus(payload(output), detected.capabilities);
          if (status.state !== 'signed_in') throw new Error('invalid login result');
          finish({ state: 'succeeded', message: 'Linktimes 已连接。', status });
        } catch {
          finish({ state: 'failed', message: '无法确认登录结果，请重新检测连接状态。' });
        }
      });
      deadline = schedule(() => {
        finish({ state: 'timed_out', message: '登录等待超时，请重新连接 Linktimes。' });
        terminate();
      }, loginTimeout);
      deadline?.unref?.();
      stopLogin = () => {
        finish({ state: 'failed', message: '登录已停止，可以重新连接。' });
        terminate();
      };
    } catch {
      child = undefined;
      finish({ state: 'failed', message: '无法启动 Linktimes 登录，请让 Agent 检查安装。' });
    }
    return readLoginStatus();
  }

  function startCliLogin() {
    // Cover discovery as well as OAuth so simultaneous clicks cannot create two tickets.
    if (pendingLogin) return pendingLogin;
    if (child || login.state === 'waiting') return Promise.resolve(readLoginStatus());
    pendingLogin = launchLogin().finally(() => { pendingLogin = undefined; });
    return pendingLogin;
  }

  return { readCliStatus, startCliLogin, readLoginStatus, stopCliLogin: () => stopLogin?.() };
}

const bridge = createCliBridge();
export const readCliStatus = bridge.readCliStatus;
export const startCliLogin = bridge.startCliLogin;
export const readLoginStatus = bridge.readLoginStatus;
export const stopCliLogin = bridge.stopCliLogin;

export async function readVideoCatalog() {
  for (const { command, prefix } of installedCommands()) {
    try {
      const { stdout } = await promisify(execFile)(command, [...prefix, 'video', 'models', '--json'], limits);
      return payload(stdout)?.models;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  throw new Error('未安装 Linktimes CLI');
}
