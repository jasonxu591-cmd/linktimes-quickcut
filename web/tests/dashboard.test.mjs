import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';

test('dashboard creates projects through a same-origin API and serves all workspace routes', async t => {
  const archive = mkdtempSync(join(tmpdir(), 'linktimes-dashboard-'));
  const script = fileURLToPath(new URL('../scripts/dashboard.mjs', import.meta.url));
  const child = spawn(process.execPath, [script], {
    env: { ...process.env, LINKTIMES_QUICKCUT_PORT: '0', WORKFLOW_ARCHIVE: archive, LINKTIMES_QUICKCUT_TEMPLATE_ROOT: join(archive, 'templates') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const closed = once(child, 'close');
      child.kill('SIGTERM');
      await closed;
    }
    rmSync(archive, { recursive: true, force: true });
  });
  const origin = await new Promise((resolve, reject) => {
    let output = '';
    const deadline = setTimeout(() => reject(new Error('dashboard startup timed out')), 8000);
    child.once('error', error => { clearTimeout(deadline); reject(error); });
    child.once('exit', code => { clearTimeout(deadline); reject(new Error(`dashboard exited (${code})`)); });
    child.stdout.on('data', chunk => {
      output += chunk;
      const url = output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (url) { clearTimeout(deadline); resolve(url); }
    });
  });
  const post = (body, headers = {}) => fetch(`${origin}/api/projects`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body,
  });
  for (const path of ['/tasks', '/delivery', '/templates', '/about', '/quickcut-icon.svg', '/LICENSE', '/THIRD_PARTY_NOTICES.md']) {
    const response = await fetch(`${origin}${path}`);
    assert.equal(response.status, 200, path);
    if (path === '/tasks') assert.match(await response.text(), /Linktimes/);
    else await response.arrayBuffer();
  }
  assert.equal((await post('{}', { Origin: 'https://unrelated.example' })).status, 403);
  assert.equal((await post('{}', { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await post('{broken')).status, 400);
  assert.equal((await post(JSON.stringify({ title: 'too large', brief: 'x'.repeat(50000) }))).status, 413);
  assert.equal((await post(JSON.stringify({ title: 'bad', kind: 'unknown' }))).status, 400);
  const response = await post(JSON.stringify({ title: 'API验证', kind: 'montage', brief: '按脚本混剪，先给预览。' }));
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.equal(result.project.kind, 'montage');
  assert.equal(JSON.parse(readFileSync(join(result.directory, 'quickcut.json'), 'utf8')).brief, '按脚本混剪，先给预览。');
  const { projects } = await (await fetch(`${origin}/api/projects?refresh=1`)).json();
  assert.equal(projects.length, 1);
  assert.equal(projects[0].id, result.project.id);
  assert.equal(projects[0].state, 'paused');
  assert.deepEqual(projects[0].versions, []);
  assert.equal((await fetch(`${origin}/api/cli-login`, { method: 'POST', headers: { Origin: 'https://unrelated.example' } })).status, 403);
  assert.deepEqual(await (await fetch(`${origin}/api/cli-login`)).json(), { state: 'idle' });
  const { templates } = await (await fetch(`${origin}/api/templates`)).json();
  assert.deepEqual(templates, []);

  const templateDir = join(archive, 'templates', 'product');
  mkdirSync(templateDir, { recursive: true });
  writeFileSync(join(templateDir, 'template.json'), JSON.stringify({ id: 'product', name: '产品演示' }));
  writeFileSync(join(templateDir, 'preview.html'), '<video controls src="preview.mp4"></video>');
  const videoBytes = Buffer.from(Array.from({ length: 256 }, (_, i) => i));
  writeFileSync(join(templateDir, 'preview.mp4'), videoBytes);
  const listed = (await (await fetch(`${origin}/api/templates`)).json()).templates;
  assert.equal(listed[0].video, '/templates/product/preview.mp4');
  const player = await fetch(`${origin}${listed[0].preview}`);
  assert.match(player.headers.get('content-security-policy'), /media-src 'self'/);
  await player.text();
  const videoUrl = `${origin}${listed[0].video}`;
  const head = await fetch(videoUrl, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-type'), 'video/mp4');
  assert.equal(head.headers.get('accept-ranges'), 'bytes');
  assert.equal(head.headers.get('content-length'), '256');
  assert.equal(head.headers.get('cross-origin-resource-policy'), 'cross-origin');
  const partial = await fetch(videoUrl, { headers: { Range: 'bytes=8-15' } });
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('content-range'), 'bytes 8-15/256');
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()), videoBytes.subarray(8, 16));
  const invalid = await fetch(videoUrl, { headers: { Range: 'bytes=300-' } });
  assert.equal(invalid.status, 416);
  assert.equal(invalid.headers.get('content-range'), 'bytes */256');
  await invalid.arrayBuffer();
  assert.equal((await fetch(`${origin}/templates/product/reference/film.html`)).status, 404);
  const outside = join(archive, 'outside.mp4');
  writeFileSync(outside, videoBytes);
  const escapeDir = join(archive, 'templates', 'escape');
  mkdirSync(escapeDir);
  writeFileSync(join(escapeDir, 'template.json'), JSON.stringify({ id: 'escape', name: '边界检查' }));
  symlinkSync(outside, join(escapeDir, 'preview.mp4'));
  assert.equal((await fetch(`${origin}/templates/escape/preview.mp4`)).status, 404);
});
