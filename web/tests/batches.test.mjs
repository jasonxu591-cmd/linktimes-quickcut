import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';

import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

test('batch gates, independent preview, duplicate detection and delivery', { timeout: 90000 }, async (t) => {
  const archive = mkdtempSync(join(tmpdir(), 'qc-batch-'));
  const child = spawn(
    process.execPath,
    [fileURLToPath(new URL('../scripts/dashboard.mjs', import.meta.url))],
    {
      env: { ...process.env, WORKFLOW_ARCHIVE: archive, LINKTIMES_QUICKCUT_PORT: '0' },
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  );
  t.after(async () => {
    if (child.exitCode === null) {
      const end = once(child, 'close');
      child.kill();
      await end;
    }
    rmSync(archive, { recursive: true, force: true });
  });
  const origin = String((await once(child.stdout, 'data'))[0]).match(/http:\/\/127\.0\.0\.1:\d+/)[0];
  async function call(path, data, fail = false) {
    const r = await fetch(
      origin + path,
      data
        ? {
            method: 'POST',
            headers: { Origin: origin, 'Content-Type': 'application/json' },
            body: Buffer.isBuffer(data) ? data : JSON.stringify(data),
          }
        : {},
    );
    const v = await r.json();
    assert.equal(r.ok, !fail, JSON.stringify(v));
    return v;
  }
  const api = '/api/batches',
    agent = '/api/workspace?action=agent';
  let b = await call(api, {
    action: 'create',
    n: 2,
    mode: '样片审核',
    title: '测试',
    type: '一品多创',
    brief: '测试剪辑',
  });
  const id = b.id,
    read = () => call(api + '?id=' + encodeURIComponent(id)),
    ws = '/api/workspace?id=' + encodeURIComponent(id);
  const png = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=blue:s=360x640',
    '-frames:v',
    '1',
    '-f',
    'image2pipe',
    '-vcodec',
    'png',
    '-',
  ]);
  await call(ws + '&action=upload&name=test.png&role=实拍&token=' + (await call(ws)).token, png);
  const asset = (await call(ws)).plan.assets[0].id;
  const op = (action, extra = {}, fail = false) =>
    call(api, { id, action, rev: b.rev, source: b.source, ...extra }, fail);
  const ticket = () => call(agent, { action: 'continue', id });
  const result = (r, v) =>
    call(agent, { ...r, action: 'result', message: '完成', change: { action: 'batch', ...v } });
  await op('plan');
  await result(await ticket(), { groups: [{ name: '测试', hook: '测试开场', count: 2, craft:[{lesson:'看清开合',source:'本批产品',reason:'操作演示'}] }] });
  b = await read();
  assert.equal(b.phase, '策略');
  b = await op('authorize', { counts: [2] });
  await op('authorize', {}, true);
  const first = await ticket();
  assert.equal(first.batch.targets.length, 1);
  const shots = [{ text: 'test', asset, seconds: 1 }];
  const rule = first.batch.groups[0].craft[0];
  await result(first, { items: [{ no: 1, shots, craft:[{id:rule.id,shots:[0]}] }] });
  for (let k = 0; k < 200; k++) {
    b = await read();
    if (!b.running) break;
    await wait(100);
  }
  const x = b.items[0];
  assert.ok(x.revision, JSON.stringify(b));
  const childApi='/api/workspace?id='+encodeURIComponent(x.id);
  const sample=await call(childApi);
  assert.equal(sample.craft.at(-1).text,'看清开合');
  await call(childApi+'&action=change&token='+sample.token,{action:'craft',craft:[{
    id:rule.id,stage:'film',range:[0,0.8],verdict:'fail',evidence:'只见静图',cause:'缺动作',fix:'补充开合过程'
  }]});
  await op('authorize', { versions: { 1: 123 } }, true);
  await op('authorize', { versions: { 1: x.revision } }, true);
  await call(childApi+'&action=change&token='+(await call(childApi)).token,{action:'craft',craft:[{
    id:rule.id,stage:'film',range:[0,0.8],verdict:'pass',evidence:'复核依据'
  }]});
  b = await op('authorize', { versions: { 1: x.revision } });
  const next = await ticket();
  assert.equal(next.batch.corrections[0].memory[0].verifiedBy,'复核依据');
  assert.equal(next.batch.corrections[0].memory[0].fix,'补充开合过程');
  await result(next, { items: [{ no: 2, shots }] });
  b = await read();
  assert.equal(b.items[1].state, '异常');
  await call(
    '/api/projects/' + encodeURIComponent(x.id) + '/edit/export?version=latest&revision=' + x.revision,
    {},
  );
  assert.equal((await read()).items[0].state, '待审听');
});
