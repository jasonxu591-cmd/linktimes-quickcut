import test from 'node:test';
import assert from 'node:assert/strict';
import {shortlist,objections} from '../scripts/product-demo.mjs';
import {similar,judge,weights,scriptPrompt} from '../scripts/product-script.mjs';

const wipe={operation:'transfer',outcome:'retained',support:'observed',target:'薄层浮灰',pain:'轨根难擦',benefit:'同时贴住轨根两侧',destination:'脏污转移到擦垫',counterexample:'只把砂粒推到边缘',basis:'模拟同款演示'};
const item=(title,demo,rank=[5,5,5,5])=>({title,rank,script:{demo}});
test('视觉冲击不能抵消错配，未经验证的厨房去油卖点落选，换场景不算新理由',()=>{
  const a=item('沙子',{...wipe,target:'沙子',outcome:'relocated'});
  const b=item('厨房重油',{...wipe,target:'油污',support:'inferred'});
  const c=item('阳台',wipe,[5,4,4,5]);
  const d=item('客厅',{...wipe,target:'灰粉'},[4,4,4,4]);
  const e=item('有同款证据的轻油灰',{...wipe,target:'轻油灰',pain:'厨房窗轨黏手',basis:'模拟同款轻油灰测试'},[4,5,5,5]);
  const {ideas,records}=shortlist([a,b,c,d,e],2,similar);
  assert.deepEqual(ideas,[e,c]);
  for(const i of [0,1,3])assert.ok(records[i].reasons.length);
  assert.throws(()=>shortlist([a,b,c,d],2,similar),/仅有 1/);
});
test('同样是推开，对推雪板可成立，对吸附擦垫不成立',()=>{
  assert.deepEqual(objections({...wipe,operation:'displace',outcome:'relocated'}),[]);
  const row={scores:weights,visible:true,credible:true,feasible:true,sync:true,distinct:true,evidence:'轨道变浅',fix:'改拍擦垫',demoFits:true,outcome:'relocated',outcomeVisible:true,noBackfire:false,outcomeEvidence:'砂粒仍在轨道末端'};
  assert.equal(judge([item('擦垫',wipe)],[row])[0].passed,false);
  assert.match(scriptPrompt({demo:wipe,limit:'不改变邻槽'},{role:'action',demoProof:true,evidence:'轨根'},false),/脏污转移到擦垫.*只把砂粒/);
});
