import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const script = (name) => fileURLToPath(new URL('../scripts/' + name + '.mjs', import.meta.url));
test(
  'a connected host handles a project, manual continuation is exclusive, approvals remain human',
  { timeout: 30000 },
  async (t) => {
    const archive = mkdtempSync(join(tmpdir(), 'qc-link-'));
    const env = { ...process.env, WORKFLOW_ARCHIVE: archive, LINKTIMES_QUICKCUT_PORT: '0' };
    delete env.LINKTIMES_QUICKCUT_AGENT_URL;
    const children = [];
    function start(name, settings = env) {
      const child = spawn(process.execPath, [script(name)], {
        env: settings,
        stdio: ['pipe', 'pipe', 'inherit'],
      });
      children.push(child);
      return child;
    }
    let wakes = 0;
    const host = createServer(async (req, res) => {
      let body = '';
      for await (const chunk of req) body += chunk;
      const task = JSON.parse(body);
      wakes++;
      res.setHeader('content-type', 'application/json');
      if (wakes > 1) {
        res.writeHead(503);
        res.end();
        return;
      }
      res.end(
        JSON.stringify({
          action: 'result',
          task: task.task,
          message: '请挑选方向',
          change: { action: 'ideas', ideas: [{ title: '方向一', detail: '先看清洁效果' }] },
        }),
      );
    });
    t.after(async () => {
      for (const c of children.reverse())
        if (c.exitCode === null && !c.signalCode) {
          const closed = once(c, 'close');
          c.kill();
          await closed;
        }
      host.close();
      rmSync(archive, { recursive: true, force: true });
    });
    host.listen(0, '127.0.0.1');
    await once(host, 'listening');
    const launch = async () => {
      const child = start('dashboard');
      const origin = String((await once(child.stdout, 'data'))[0]).match(/http:\/\/127\.0\.0\.1:\d+/)[0];
      return { child, origin };
    };
    let { child, origin } = await launch();
    const post = (path, body) =>
      fetch(origin + path, {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    const task = (body) => post('/api/workspace?action=agent', body);
    const listener = start('agent-listener', {
      ...env,
      LINKTIMES_QUICKCUT_PORT: new URL(origin).port,
      LINKTIMES_QUICKCUT_AGENT_URL: 'http://127.0.0.1:' + host.address().port + '/wake',
    });
    const { project, workspaceUrl } = await (
      await post('/api/projects', { title: '联动测试', kind: 'creative', brief: '先出方案' })
    ).json();
    assert.equal(new URL(workspaceUrl).origin,origin);
    assert.equal(new URL(workspaceUrl).pathname,'/workspace');
    assert.equal(new URL(workspaceUrl).searchParams.get('id'),project.id);
    assert.equal(new URL(workspaceUrl).searchParams.get('page'),'assets');
    const api = '/api/workspace?id=' + encodeURIComponent(project.id);
    const read = async (suffix = '') => (await fetch(origin + api + suffix)).json();
    async function until(check) {
      for (let i = 0; i < 100; i++) {
        const result = await read('&action=poll');
        if (check(result)) return result;
        await wait(100);
      }
      assert.fail('等待回写超时');
    }
    await until((v) => v.agent?.automatic);
    const done = await until((v) => v.agent?.state === 'done');
    assert.equal(done.event.page, 'ideas');
    assert.equal((await read()).approved.idea, false);
    assert.equal(wakes, 1);
    const choose = await post(api + '&action=change&token=' + done.token, { action: 'choose', index: 0 });
    assert.equal(choose.status, 200);
    await until((v) => v.agent?.state === 'manual');
    const stopped = once(listener, 'close');
    listener.kill();
    await stopped;
    assert.equal(wakes, 2);
    const quit = once(child, 'close');
    child.kill();
    await quit;
    ({ child, origin } = await launch());
    const cli = (...args) =>
      JSON.parse(
        execFileSync(process.execPath, [script('workspace-agent'), ...args], {
          env: { ...env, LINKTIMES_QUICKCUT_PORT: new URL(origin).port },
        }),
      );
    const claim = cli('continue');
    assert.equal(claim.kind, 'storyboard');
    assert.ok(claim.available);
    assert.equal((await (await task({ action: 'continue' })).json()).available, false);
    const result = { ...claim, action: 'result', message: '分镜待确认' };
    assert.equal((await task({ ...result, change: { action: 'approve', key: 'script' } })).status, 400);
    assert.equal(
      (await task({ ...result, change: { action: 'draft', shots: [{ text: '试试', seconds: 2 }] } })).status,
      200,
    );
    assert.equal((await task(result)).status, 409);
    const draft = await read();
    assert.equal(draft.approved.script, false);
    assert.equal(draft.plan.shots.length, 1);
    assert.equal(
      (await post(api + '&action=change&token=' + draft.token, { action: 'approve', key: 'script' })).status,
      200,
    );
    const old = cli('continue');
    assert.equal(old.kind, 'pictures');
    const data = await read();
    assert.equal(
      (
        await post(api + '&action=change&token=' + data.token, {
          action: 'brief',
          route: 'creative',
          brief: '新需求',
        })
      ).status,
      200,
    );
    assert.equal((await task({ ...old, action: 'result', message: '旧回复' })).status, 409);
    const png = execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=red:s=32x32',
      '-frames:v',
      '1',
      '-f',
      'image2pipe',
      '-vcodec',
      'png',
      '-',
    ]);
    for (let i = 0; i < 2; i++) {
      const response = await fetch(
        origin +
          api +
          '&action=upload&name=ref.png&role=' +
          encodeURIComponent('风格参考') +
          '&token=' +
          (await read()).token,
        { method: 'POST', headers: { Origin: origin }, body: png },
      );
      assert.equal(response.status, 200);
    }
    const [a, b] = await Promise.all([task({ action: 'continue' }), task({ action: 'continue' })]);
    const claims = [await a.json(), await b.json()].filter((v) => v.available);
    assert.equal(claims.length, 1);
    assert.equal(claims[0].kind, 'materials');
    assert.equal((await read()).plan.assets.length, 2);
  },
);
