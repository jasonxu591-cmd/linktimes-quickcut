import test from 'node:test';
import assert from 'node:assert/strict';
import { change, confirmed } from '../scripts/workspace-model.mjs';
import { matchShots } from '../dashboard/story-model.js';
import { requestMatch } from '../scripts/story-agent.mjs';
import { updatePlan } from '../scripts/story-api.mjs';
function sample() {
  const p = {
    workspace: { route: 'creative' },
    revision: 0,
    shots: [],
    assets: [
      { id: 'ref', kind: 'image', role: '风格参考' },
      { id: 'a', kind: 'video', role: '实拍', duration: 8, hasAudio: true },
    ],
  };
  change(p, { action: 'ideas', ideas: [{ title: '清洁', detail: '窗口特写' }] });
  return p;
}
test('creative workflow confirms exact plan and invalidates affected decisions', () => {
  const p = sample();
  const draft = {
    action: 'draft',
    shots: [{ text: '试一试', cue: '特写', seconds: 3, keyframes: [{ id: 'ref' }] }],
  };
  assert.throws(() => change(p, draft), /确认创意/);
  change(p, { action: 'choose', index: 0 });
  change(p, draft);
  change(p, { action: 'approve', key: 'script' });
  const uid = p.shots[0].uid;
  change(p, { action: 'replace', uid, asset: 'a' });
  assert.equal(p.shots[0].originalSound, true);
  change(p, { action: 'approve', key: 'frames' });
  change(p, { action: 'edit', uid, seconds: 4 });
  assert.equal(confirmed(p, 'script'), false);
  assert.equal(confirmed(p, 'frames'), false);
  assert.equal(confirmed(p, 'idea'), true);
  change(p, { action: 'undo' });
  assert.equal(confirmed(p, 'frames'), true);
  assert.throws(() => change(p, { action: 'replace', asset: 'a', uid, offset: 7 }), /不足/);
  change(p, { action: 'insert', uid, asset: 'a' });
  assert.notEqual(p.shots[1].uid, uid);
  assert.equal(p.shots[0].uid, uid);
});
test('both matchers exclude references and unclassified assets', () => {
  const p = sample();
  p.assets.pop();
  p.assets[0].name = '日出.png';
  const shots = [{ text: '日出', cue: '日出', seconds: 1 }];
  matchShots(shots, p.assets, false);
  assert.ok(!shots[0].asset);
  assert.throws(() => requestMatch(p), /导入/);
});
test('reorder retains shot identities and on-location sound', () => {
  const shots = ['one', 'two'].map((uid) => ({
    uid,
    asset: 'a',
    offset: 0,
    text: uid,
    cue: '',
    seconds: 1,
    originalSound: uid === 'two',
  }));
  const p = { shots, assets: [{ id: 'a', kind: 'video' }] };
  const next = updatePlan(p, { shots: shots.slice().reverse() });
  assert.equal(next.shots[0].uid, 'two');
  assert.ok(next.shots[0].originalSound);
});
