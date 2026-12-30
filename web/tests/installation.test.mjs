import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

test('shared registration is idempotent, discovers new hosts and protects existing skills', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'quickcut-hosts-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const own = join(home, '.cursor', 'skills', 'linktimes-quickcut');
  mkdirSync(own, { recursive: true });
  writeFileSync(join(own, 'SKILL.md'), 'user skill');
  const cli = fileURLToPath(new URL('../scripts/quickcut-install.mjs', import.meta.url));
  const run = (action) =>
    JSON.parse(
      execFileSync(process.execPath, [cli, action], {
        env: { ...process.env, QUICKCUT_USER_HOME: home },
        encoding: 'utf8',
      }),
    );
  const a = run('register');
  assert.equal(a.conflicts.length, 1);
  assert.equal(a.entries.length, 1);
  assert.deepEqual(run('register'), a);
  mkdirSync(join(home, '.claude'));
  const b = run('register');
  assert.equal(b.entries.length, 2);
  assert.deepEqual(run('status'), b);
  for (const file of b.entries) {
    const skill = readFileSync(file, 'utf8');
    assert.ok(skill.includes(b.root));
    assert.ok(skill.includes('--resume'));
  }
  assert.equal(readFileSync(join(own, 'SKILL.md'), 'utf8'), 'user skill');
});
