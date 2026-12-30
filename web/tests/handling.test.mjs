import test from 'node:test';
import assert from 'node:assert/strict';
import {planHandling,observeHandling,continuity,auditHandling} from '../scripts/handling.mjs';
import {grip,seen,motion,reference} from './handling-fixtures.mjs';

test('双手穿戴需要独立机位，支架产品可无人操作，交接需说明',()=>{
  assert.throws(()=>planHandling({...grip,camera:'right'}),/持机/);
  const wear={...grip,hands:'both',endHands:'both',contact:'双手捏住镜腿',finish:'双手捏住镜腿',force:'向耳后推',basis:'镜腿已展开'};
  assert.throws(()=>planHandling({...wear,camera:'left'}),/持机/);
  assert.throws(()=>planHandling({...wear,endHands:'none'}),/改变/);
  const stand=planHandling({...grip,hands:'none',endHands:'none',contact:'底座支撑',finish:'底座支撑',force:'自重压稳',basis:'底部防滑'});
  assert.ok(continuity({handling:planHandling(wear)},{handling:stand}));
  assert.equal(continuity({handling:wear},{handling:stand,transition:'切到另一产品'}),'');
  assert.equal(observeHandling({...reference,hands:'unclear'}).hands,'unclear');
});

test('视频需要片段内三次观察，结束换手会被发现',()=>{
  for(const a of [seen,{...motion,times:[0,0,0]}, {...motion,times:[0,.4,2]}])
    assert.throws(()=>auditHandling(grip,a,true,[0,1]));
  assert.deepEqual(auditHandling(grip,{...motion,endHands:'both'},true,[0,1]).issues,['结束用手不符']);
});
