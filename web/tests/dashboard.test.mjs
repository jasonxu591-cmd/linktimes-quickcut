import test from 'node:test';
import { probe, workspaceService } from '../scripts/workspace-service.mjs';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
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
  assert.equal(await probe(origin), 'ready');
  assert.equal((await (await fetch(origin+'/api/updates')).json()).status,'disabled');
  assert.equal((await fetch(origin+'/api/updates',{method:'POST',headers:{Origin:'https://example.com'}})).status,403);
  assert.equal((await fetch(origin+'/updates.js')).status,200);
  assert.match(await (await fetch(origin+'/about')).text(),/检查更新/);
  assert.match(await (await fetch(origin+'/tasks')).text(),/href="\/guide"/);
  const manual = await (await fetch(origin+'/guide')).text();
  assert.match(manual,/从产品资料做创意/);
  for(const [,link] of manual.matchAll(/(?:src|href)="([^"]+)"/g)){
    if(link.startsWith('#')) assert.ok(manual.includes('id="'+decodeURIComponent(link.slice(1))+'"'),link);
    else if(!link.startsWith('https://'))assert.equal((await fetch(new URL(link,origin+'/guide'))).status,200,link);
  }
  assert.equal((await workspaceService(Number(new URL(origin).port))).origin, origin);
  const post = (body, headers = {}) => fetch(`${origin}/api/projects`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body,
  });
  for (const path of ['/story', '/story.js', '/story-model.js', '/story.css', '/tasks', '/delivery', '/templates', '/about', '/quickcut-icon.svg', '/LICENSE', '/THIRD_PARTY_NOTICES.md']) {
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

  const story = await (await post(JSON.stringify({title:'分镜',kind:'script',brief:'日出。海边。'}))).json();
  const endpoint = origin+'/api/story?id='+encodeURIComponent(story.project.id);
  const initial = await (await fetch(endpoint)).json();
  assert.equal(initial.shots.length,2);
  initial.shots[0].text='海上日出';
  const update = site=>fetch(endpoint+'&action=save&revision=0',{
    method:'POST',headers:{Origin:site,'Content-Type':'application/json'},body:JSON.stringify(initial)
  });
  assert.equal((await update('https://unrelated.example')).status,403);
  assert.equal((await update(origin)).status,200);
  assert.equal((await update(origin)).status,409);
  assert.equal((await (await fetch(endpoint)).json()).shots[0].text,'海上日出');
  assert.equal((await fetch(endpoint+'&action=media&file=../quickcut.json')).status,404);

  for(const route of ['/workspace','/workspace.js','/workspace.css','/player.js']){
    assert.equal((await fetch(origin+route)).status,200);
  }
  const work=origin+'/api/workspace?id='+encodeURIComponent(story.project.id);
  const draft=await (await fetch(work)).json();
  const bridge=(action,input,token=draft.token)=>fetch(work+'&action='+action+'&token='+token,{
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(input)
  });
  const selection={tab:'first-browser',seq:1,kind:'shot',page:'shots',indices:[0]};
  const context=async()=> (await fetch(origin+'/api/workspace?action=context')).json();
  assert.equal((await bridge('context',selection)).status,200);
  assert.equal((await context()).shots[0].text,'海上日出');
  // Run the same tools an independent local agent would use, without host-specific settings.
  const runTool = (name, ...args) => execFileSync(process.execPath, [
    fileURLToPath(new URL('../scripts/' + name + '.mjs', import.meta.url)), ...args,
  ], {
    encoding: 'utf8',
    env: { ...process.env, WORKFLOW_ARCHIVE: archive, LINKTIMES_QUICKCUT_PORT: new URL(origin).port },
    timeout: 8000,
  }).trim();
  assert.equal(runTool('workspace-open'), origin + '/tasks');
  assert.deepEqual(JSON.parse(runTool('workspace-open', '--json')), {
    url: origin + '/tasks', api: origin + '/api/workspace', reused: true,
  });
  const selected = JSON.parse(runTool('workspace-agent', 'context', story.project.id));
  const restart = () => JSON.parse(runTool('workspace-open','--json','--resume'));
  const continued = restart();
  assert.equal(continued.resume.id,story.project.id);
  assert.equal(continued.resume.index,0);
  assert.equal(continued.resume.page,'shots');
  assert.equal(new URL(continued.url).pathname,'/workspace');
  assert.equal((await bridge('context',{tab:selection.tab,close:true})).status,200);
  assert.ok((await context()).error);
  assert.equal(restart().resume.index,0);
  assert.equal((await bridge('context',selection)).status,200);
  assert.equal(selected.token, draft.token);
  assert.deepEqual(selected.shots, (await context()).shots);
  const planRead = JSON.parse(runTool('workspace-agent', 'read', story.project.id, '', selected.version));
  assert.equal(planRead.plan.shots[0].uid, draft.plan.shots[0].uid);
  assert.equal((await bridge('context',selection)).status,400);
  assert.equal((await bridge('context',{...selection,tab:'second-browser'})).status,200);
  assert.ok((await context()).ambiguous);
  assert.equal(restart().url,origin+'/tasks');
  assert.equal((await bridge('context',{...selection,seq:2,pinned:true})).status,200);
  assert.equal((await context()).tab,selection.tab);
  const edit={action:'edit',uid:draft.plan.shots[0].uid,seconds:4};
  assert.equal((await bridge('change',edit)).status,200);
  assert.equal((await bridge('change',edit)).status,409);
  assert.match((await context()).error,/失效/);
  assert.equal(await probe(origin),'ready');
  assert.equal(restart().reused,true);
  assert.equal(restart().resume.index,undefined);
  const saved=await (await fetch(work)).json();
  assert.equal((await bridge('context',{...selection,seq:3,pinned:true},saved.token)).status,200);
  const file=join(story.directory,'edit-plan.json');
  const newer=JSON.parse(readFileSync(file,'utf8'));
  newer.revision++;
  writeFileSync(file,JSON.stringify(newer));
  const changed = restart().resume; assert.equal(changed.changed,true,JSON.stringify(changed));
  assert.equal(restart().resume.index,undefined);
  assert.equal((await fetch(work+'&action=media&key=0')).status,404);
  const creative=await (await post(JSON.stringify({title:'创意',kind:'creative'}))).json();
  const api=origin+'/api/workspace?id='+encodeURIComponent(creative.project.id);
  const state=await (await fetch(api)).json();
  assert.equal(state.plan.revision,-1);
  assert.equal((await fetch(api+'&action=change&token='+state.token,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({action:'ideas',ideas:[{title:'A',detail:'清洁'}]})})).status,200);
  assert.equal((await (await fetch(api)).json()).plan.revision,0);

  const folder=join(creative.directory,'02-剪辑工程','latest');
  mkdirSync(join(folder,'captions'),{recursive:true});
  writeFileSync(join(folder,'film.html'),'<html><head><meta name="viewport" content="width=720, height=1280"></head><body><section><track kind="captions" src="captions/字幕.vtt" label="字幕"></section><section><video src="test.mp4#t=0,3"></video></section></body></html>');
  writeFileSync(join(folder,'test.mp4'),videoBytes);
  const vtt=join(folder,'captions','字幕.vtt');
  writeFileSync(vtt,'WEBVTT\n\nc1\n00:00:00.000 --> 00:00:02.000 region:main\n现有字幕\n');
  const preview=await (await fetch(api)).json();
  assert.ok(preview.film.simple);
  assert.equal(preview.film.cues[0].text,'现有字幕');
  const timeline = api+'&action=context&token='+preview.token;
  const setPosition = body => fetch(timeline,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const tab='preview-browser';
  assert.equal((await setPosition({tab,seq:1,page:'preview',kind:'clip',t:1.25,indices:[0]})).status,200);
  await setPosition({tab,close:true});
  const point=await (await fetch(api+'&action=resume')).json();
  assert.equal(point.t,1.25);
  assert.equal((await (await fetch(api+'&restore=1')).json()).resume.t,1.25);
  writeFileSync(vtt,'WEBVTT\n');
  assert.equal((await (await fetch(api+'&action=resume')).json()).t,undefined);
  assert.notEqual((await (await fetch(api)).json()).token,preview.token);
});


test('launcher rejects a different installation and an old dashboard without workspace API', async t => {
  let legacy = false;
  const server = createServer((req, res) => {
    res.writeHead(legacy && req.url === '/api/launcher-ready' ? 204 : 404);
    res.end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  assert.equal(await probe(origin), 'occupied');
  legacy = true;
  assert.equal(await probe(origin), 'occupied');
});
