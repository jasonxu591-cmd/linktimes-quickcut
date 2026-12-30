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
test('H3 默认值、任务选择及短镜头时长',async()=>{
  const {shotModel}=await import('../scripts/video-model.mjs');
  const options=videoOptions(['other','minimax-h3-route-e'].map(model=>({model,resolutions:['720P'],durationRange:[5,15]})));
  assert.deepEqual(shotModel(options,null,3),{model:'minimax-h3-route-e',resolution:'720P',duration:5});
  assert.equal(shotModel(options,{model:'other'},6).model,'other');
  assert.throws(()=>shotModel(options,null,16));
});
