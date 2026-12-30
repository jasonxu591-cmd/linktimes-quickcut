import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { createProject, ProjectInputError } from '../scripts/project-create.mjs';

function fixture(t) {
  const archiveRoot = mkdtempSync(join(tmpdir(), 'linktimes-project-'));
  t.after(() => rmSync(archiveRoot, { recursive: true, force: true }));
  const records = [];
  return { archiveRoot, now: new Date('2026-12-07T17:10:00Z'), register: (...args) => records.push(args), records };
}

test('creates a local archive with the China date, brief, and waiting state', t => {
  const options = fixture(t);
  const result = createProject({ title: ' 产品讲解 ', brief: '保留原声，校对字幕。', kind: 'recording' }, options);
  assert.equal(result.project.id, '20261208_产品讲解');
  assert.deepEqual(readdirSync(result.directory).sort(), ['01-原素材', '02-剪辑工程', '03-交付', 'quickcut.json', '剪辑需求.md'].sort());
  assert.equal(JSON.parse(readFileSync(join(result.directory, 'quickcut.json'))).brief, '保留原声，校对字幕。');
  assert.equal(options.records[0][1], 'paused');
  assert.match(readFileSync(join(result.directory, '剪辑需求.md'), 'utf8'), /保留原声，校对字幕/);
});

test('never overwrites same-name archives or treats a title as a path', t => {
  const options = fixture(t);
  const input = { title: '../../短片\\测试' };
  const first = createProject(input, options);
  const second = createProject(input, options);
  assert.notEqual(first.directory, second.directory);
  assert.equal(relative(options.archiveRoot, first.directory), basename(first.directory));
  assert.match(second.project.id, /_2$/);
});

test('rejects malformed inputs before creating files', t => {
  const options = fixture(t);
  for (const input of [null, [], {}, { title: '' }, { title: 'a\nb' }, { title: 'a'.repeat(81) }, { title: 'test', kind: 'unknown' }, { title: 'test', brief: {} }, { title: 'test', brief: 'x'.repeat(8001) }]) {
    assert.throws(() => createProject(input, options), ProjectInputError);
  }
  assert.deepEqual(readdirSync(options.archiveRoot), []);
});

test('rolls back a newly created directory if task registration fails', t => {
  const options = fixture(t);
  assert.throws(() => createProject({ title: 'test' }, { ...options, register() { throw new Error('database unavailable'); } }), /database unavailable/);
  assert.deepEqual(readdirSync(options.archiveRoot), []);
});

test('keeps a product reference brief pending without assuming recording or creating shots', t => {
  const options = fixture(t);
  const brief = '产品图和清洁参考片，菲律宾市场，不露脸';
  for (const input of [{ title: '窗户清洁刷', brief }, { title: '窗户清洁刷', brief, kind: 'auto' }]) {
    const { directory } = createProject(input, options);
    const saved = JSON.parse(readFileSync(join(directory, 'quickcut.json')));
    assert.equal(saved.kind, 'auto');
    assert.equal(saved.brief, brief);
    assert.equal(options.records.at(-1)[1], 'paused');
    assert.deepEqual(readdirSync(join(directory, '02-剪辑工程')), []);
    assert.ok(!readdirSync(directory).includes('edit-plan.json'));
  }
});
