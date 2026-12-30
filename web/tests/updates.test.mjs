import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { latest, newer, download } from '../scripts/quickcut-releases.mjs';

const repo = { id: 1485849132, full_name: 'jasonxu591-cmd/linktimes-quickcut' };
const version = '999999.10.0';
const info = { tag_name: 'v' + version, draft: false, prerelease: false };
const asset = {
  name: 'linktimes-quickcut-' + version + '.json.gz',
  id: 9812,
  size: 88,
  state: 'uploaded',
  digest: 'sha256:' + 'c'.repeat(64),
};
const mock =
  (release, identity = repo) =>
  async (url) =>
    url.endsWith('/latest') ? release : Response.json(identity);
test('online checks distinguish no release, current, incomplete, stable and failed checks', async () => {
  assert.ok(newer('1.10.0', '1.9.5'));
  assert.ok(!newer('1.1.0', '1.1.0'));
  assert.equal((await latest(mock(new Response(null, { status: 404 })))).status, 'empty');
  assert.equal((await latest(mock(Response.json({ tag_name: 'v0.0.1' })))).status, 'current');
  assert.equal((await latest(mock(Response.json(info)))).status, 'incomplete');
  assert.equal((await latest(mock(Response.json({ ...info, assets: [asset] })))).status, 'available');
  await assert.rejects(latest(mock(Response.json({ ...info, prerelease: true }))));
  await assert.rejects(latest(mock(Response.json(info), { ...repo, id: 12 })));
  await assert.rejects(latest(mock(new Response(null, { status: 403 }))));
});
test('download checks are enforced before staging executable content', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'qc-asset-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const pkg = { name: 'linktimes-quickcut', version };
  const blob = (path) =>
    gzipSync(
      JSON.stringify({ ...pkg, files: [[path, Buffer.from(JSON.stringify(pkg)).toString('base64')]] }),
    );
  const valid = blob('web/package.json');
  const install = (buffer, body = buffer) =>
    download(
      {
        asset: 1,
        version,
        size: buffer.length,
        digest: 'sha256:' + createHash('sha256').update(buffer).digest('hex'),
      },
      dir,
      async () => new Response(body),
    );
  await assert.rejects(install(valid, Buffer.alloc(valid.length)), /校验/);
  await assert.rejects(install(blob('web/scripts/../../../outside')), /路径/);
  await assert.rejects(install(blob('.workflow/projects.sqlite')), /路径/);
  await assert.rejects(
    download({ asset: 1 }, dir, async () => Response.redirect('https://example.com', 302)),
    /不受信任/,
  );
  await install(valid);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'web/package.json'))), pkg);
});
