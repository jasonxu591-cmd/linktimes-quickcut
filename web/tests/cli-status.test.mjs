import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createCliBridge } from '../scripts/cli-status.mjs';

const commands = [{ command: 'linktimes', prefix: [] }];
const json = data => ({ stdout: JSON.stringify({ ok: true, data }) });
const caps = { name: 'linktimes-cli', version: '0.6.6', capabilities: [{ name: 'audio' }, { name: 'video' }] };
const identity = { loggedIn: true, userName: '剪辑同事', orgName: 'Linktimes', accountUid: 'account-123',
  tokenExpireAt: '2999-01-01T00:00:00Z', token: 'secret-token', baseUrl: 'https://private-api', roles: ['ADMIN'] };
const statusRunner = auth => async (_command, args) => json(args[0] === 'capabilities' ? caps : auth);

function loginFixture(options = {}) {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kills = [];
  child.kill = signal => { child.kills.push(signal); return true; };
  const calls = [];
  const timers = new Set();
  const bridge = createCliBridge({ commands, run: statusRunner(identity),
    spawnProcess: (...args) => { calls.push(args); return child; },
    schedule: (callback, delay) => {
      const timer = { callback, delay, unref() {} };
      timers.add(timer);
      return timer;
    }, cancel: timer => timers.delete(timer), ...options });
  return { child, calls, timers, bridge };
}

test('detects missing CLI without exposing process errors', async () => {
  const bridge = createCliBridge({ commands, run: async () => { throw Object.assign(new Error('secret local path'), { code: 'ENOENT' }); } });
  assert.deepEqual(await bridge.readCliStatus(), { state: 'missing' });
});

test('falls back to an installed CLI and uses only Linktimes JSON contracts', async () => {
  const calls = [];
  const bridge = createCliBridge({ commands: [...commands, { command: '/installed/linktimes', prefix: [] }],
    run: async (command, args) => {
      calls.push({ command, args });
      if (command === 'linktimes') throw Object.assign(new Error(), { code: 'ENOENT' });
      return json(args[0] === 'capabilities' ? caps : { loggedIn: false, hint: 'private information' });
    } });
  assert.equal((await bridge.readCliStatus()).state, 'signed_out');
  assert.deepEqual(calls.map(call => call.args), [
    ['capabilities', '--json'], ['capabilities', '--json'], ['auth', 'status', '--json'],
  ]);
});

test('detects incompatible capability output', async () => {
  const bridge = createCliBridge({ commands, run: async () => json({ name: 'other-cli', capabilities: [] }) });
  assert.deepEqual(await bridge.readCliStatus(), { state: 'upgrade_required' });
});

test('reports process timeouts as unavailable without exposing diagnostics', async () => {
  const bridge = createCliBridge({ commands, run: async () => { throw Object.assign(new Error('secret-token'), { code: 'ETIMEDOUT' }); } });
  assert.deepEqual(await bridge.readCliStatus(), { state: 'unavailable' });
});

test('publishes only account and supported capability fields', async () => {
  const bridge = createCliBridge({ commands, run: async (_command, args) => json(args[0] === 'capabilities'
    ? { ...caps, token: 'capability-secret', capabilities: [...caps.capabilities, { name: 'secret-capability' }, { name: 'audio' }] } : identity) });
  assert.deepEqual(await bridge.readCliStatus(), { state: 'signed_in', nickname: '剪辑同事', workspace: 'Linktimes',
    accountId: 'account-123', capabilities: ['audio', 'video'], version: '0.6.6' });
});

test('treats both explicit and timestamp expiry as signed out', async () => {
  for (const auth of [{ ...identity, expired: true }, { ...identity, tokenExpireAt: '2000-01-01T00:00:00Z' }]) {
    const result = await createCliBridge({ commands, run: statusRunner(auth) }).readCliStatus();
    assert.equal(result.state, 'signed_out');
    assert.equal(result.reason, 'expired');
    assert.equal(result.nickname, undefined);
  }
});

test('does not return raw CLI failure output or identity fields on failure', async () => {
  const bridge = createCliBridge({ commands, run: async (_command, args) => {
    if (args[0] === 'capabilities') return json(caps);
    throw Object.assign(new Error('secret-token'), { stdout: 'secret-token', stderr: 'https://login/?ticket=secret-token' });
  } });
  assert.deepEqual(await bridge.readCliStatus(), { state: 'unavailable' });
});

test('status checks share an in-progress request', async () => {
  let calls = 0;
  const bridge = createCliBridge({ commands, run: async (_command, args) => { calls++; return json(args[0] === 'capabilities' ? caps : identity); } });
  const [a, b] = await Promise.all([bridge.readCliStatus(), bridge.readCliStatus()]);
  assert.deepEqual(a, b);
  assert.equal(calls, 2);
});

test('only explicit login starts OAuth and repeated clicks share the process', async () => {
  const { child, bridge, calls, timers } = loginFixture();
  assert.deepEqual(bridge.readLoginStatus(), { state: 'idle' });
  assert.equal(calls.length, 0);
  const [a, b] = await Promise.all([bridge.startCliLogin(), bridge.startCliLogin()]);
  assert.equal(a.state, 'waiting');
  assert.deepEqual(a, b);
  assert.equal((await bridge.startCliLogin()).state, 'waiting');
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0][1], ['auth', 'login', '--json']);
  assert.equal(calls[0][2].shell, undefined);
  child.stderr.emit('data', Buffer.from('https://account.example/?ticket=secret-token'));
  assert.doesNotMatch(JSON.stringify(bridge.readLoginStatus()), /secret-token|https/);
  child.stdout.emit('data', Buffer.from(JSON.stringify({ ok: true, data: identity })));
  child.emit('close', 0);
  const result = bridge.readLoginStatus();
  assert.equal(result.state, 'succeeded');
  assert.equal(result.status.nickname, '剪辑同事');
  assert.doesNotMatch(JSON.stringify(result), /secret-token|private-api|ADMIN/);
  assert.equal(timers.size, 0);
  result.status.nickname = 'mutated';
  assert.equal(bridge.readLoginStatus().status.nickname, '剪辑同事');
});

test('CLI login failure never forwards error messages or URLs', async () => {
  const { child, bridge, timers } = loginFixture();
  await bridge.startCliLogin();
  child.stdout.emit('data', Buffer.from(JSON.stringify({ ok: false, message: 'secret-token', hint: 'https://login.example/' })));
  child.emit('close', 3);
  assert.equal(bridge.readLoginStatus().state, 'failed');
  assert.doesNotMatch(JSON.stringify(bridge.readLoginStatus()), /secret-token|https/);
  assert.equal(timers.size, 0);
});

test('login timeout terminates its child and does not launch a second ticket before close', async () => {
  const { child, bridge, calls, timers } = loginFixture();
  await bridge.startCliLogin();
  const deadline = [...timers].find(timer => timer.delay === 310_000);
  deadline.callback();
  assert.equal(bridge.readLoginStatus().state, 'timed_out');
  assert.deepEqual(child.kills, ['SIGTERM']);
  await bridge.startCliLogin();
  assert.equal(calls.length, 1);
  const force = [...timers].find(timer => timer.delay === 1_000);
  force.callback();
  assert.deepEqual(child.kills, ['SIGTERM', 'SIGKILL']);
  child.emit('close', null);
  assert.equal(timers.size, 0);
});

test('closed app stops login and CLI timeout is reported clearly', async () => {
  const fixture = loginFixture();
  await fixture.bridge.startCliLogin();
  fixture.bridge.stopCliLogin();
  assert.deepEqual(fixture.child.kills, ['SIGTERM']);
  fixture.child.emit('close', null);
  assert.equal(fixture.timers.size, 0);
  const timeout = loginFixture();
  await timeout.bridge.startCliLogin();
  timeout.child.emit('close', 7);
  assert.equal(timeout.bridge.readLoginStatus().state, 'timed_out');
  assert.equal(timeout.timers.size, 0);
});

test('missing CLI never starts OAuth', async () => {
  const fixture = loginFixture({ run: async () => { throw Object.assign(new Error('private path'), { code: 'ENOENT' }); } });
  const status = await fixture.bridge.startCliLogin();
  assert.equal(status.state, 'failed');
  assert.equal(status.reason, 'missing');
  assert.equal(fixture.calls.length, 0);
});
