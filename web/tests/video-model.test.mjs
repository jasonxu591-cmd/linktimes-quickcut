import test from 'node:test';
import assert from 'node:assert/strict';
import { videoOptions } from '../scripts/video-model.mjs';

test('Linktimes model choices use supported resolution and omit private routing fields', () => {
  const choices = videoOptions([
    { model: 'other', resolutions: ['1080P'] },
    { model: 'internal', displayName: '示例', resolutions: ['720P'], durationRange: [1, 10],
      durationRangeByResolution: { '720P': [2, 8] }, inputTypes: ['image'] },
  ]);
  assert.equal(choices.length, 1);
  const [{ info, spec }] = choices;
  assert.equal(spec.model, 'internal');
  assert.equal(info.name, '示例');
  assert.deepEqual([info.min, info.max], [2, 8]);
  assert.equal(JSON.stringify(info).includes('internal'), false);
});
