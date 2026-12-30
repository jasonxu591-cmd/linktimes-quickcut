import test from 'node:test';
import assert from 'node:assert/strict';
import {readUses,productInsight} from '../scripts/product-insight.mjs';

const facts=[
  {kind:'structure',role:'产品外观',asset:'a',text:'背包侧面有拉链开口'},
  {kind:'operation',role:'使用说明',asset:'b',text:'拉开侧袋取出卡片'},
  {kind:'limit',role:'使用说明',asset:'b',text:'只适合存放薄片'}
];
const use={fact:1,operation:'experience',trigger:'排队刷卡进站',obstacle:'不想翻开整个背包',next:'从侧袋取卡进站',
  objection:'担心卡片会掉',counterexample:'需要先放下背包才能取卡',refs:['buyer']};
const market={audience:'通勤族',objection:'担心侧袋卡片掉落',alternative:'外套口袋',
  sources:[{id:'other',topic:'objection',url:'https://example.org/a',observation:'金属扣是否会生锈'},
    {id:'buyer',topic:'objection',url:'https://example.org/b',observation:'侧袋会不会掉卡片'},
    {id:'style',asset:'v',range:[0,1],observation:'很快就拿到了卡片'}]};

test('明确购买任务、阻碍和下一步，来源只支持假设，不接受作者自称的实测',()=>{
  const raw={...use,refs:['buyer','buyer'],status:'observed',claim:'performance',score:99};
  const uses=readUses([raw],facts,market);
  assert.deepEqual(uses,[use]);
  const insight=productInsight({uses,facts,unknowns:['侧袋防水能力']},market);
  const [task]=insight.opportunities;
  assert.equal(task.use,0);
  assert.equal(task.fact,1);
  assert.equal(task.claim,'process');
  assert.equal(task.status,'hypothesis');
  assert.ok(task.question.includes(use.next));
  assert.ok(task.verify.includes(use.counterexample));
  assert.deepEqual(insight.limits,[facts[2].text]);
  assert.deepEqual(insight.unknowns,['侧袋防水能力']);
  assert.ok(insight.opportunities.every(x=>x.fact!==2));
  assert.equal(insight.facts[1].asset,'b');
  assert.equal(insight.facts[1].text,facts[1].text);
});

test('拒绝不存在的事实、无效市场来源、重复任务和缺失反例',()=>{
  for(const patch of [{fact:'1'},{fact:2},{fact:40},{refs:['wrong']},{operation:'miracle'},
      {obstacle:use.trigger},{counterexample:''},{next:{trim:1}}]){
    assert.throws(()=>readUses([{...use,...patch}],facts,market),{status:400});
  }
  assert.throws(()=>readUses([use,{...use,trigger:'排队，刷卡进站！'}],facts,market),/只记录一次/);
  assert.throws(()=>readUses(Array(25).fill(use),facts,market),/24/);
});

test('旧任务无使用观察仍能按当地顾虑和本品操作发散，风格参考和未知项不能变成事实',()=>{
  const insight=productInsight({facts,unknowns:['卡片会不会被雨淋湿']},market);
  assert.deepEqual(insight.opportunities.find(x=>x.kind==='objection').refs,['buyer']);
  assert.equal(insight.opportunities.find(x=>x.kind==='objection').fact,1);
  assert.deepEqual(insight.opportunities.find(x=>x.kind==='alternative').refs,[]);
  assert.ok(insight.opportunities.some(x=>x.kind==='unknown'&&x.question.includes('雨淋湿')));
  assert.equal(insight.facts.length,facts.length);
  assert.doesNotMatch(JSON.stringify(insight),/很快就拿到了/);
  assert.deepEqual(productInsight().opportunities,[]);
  assert.deepEqual(readUses(undefined,facts),[]);
});

test('仅有结构时保留待验证的使用情境，不把操作效果提升为已有依据',()=>{
  const basket={facts:[{kind:'structure',role:'产品外观',asset:'box',text:'储物筐侧壁带折痕'}],
    uses:[{fact:0,operation:'transform',trigger:'洗完衣服',obstacle:'空筐占地方',next:'把空筐折好收进柜子',
      objection:'怕反复折叠后开裂',counterexample:'折叠后底座仍然过宽'}]};
  const insight=productInsight(basket);
  const [task]=insight.opportunities;
  assert.equal(task.status,'hypothesis');
  assert.equal(task.claim,'structure');
  assert.equal(task.operation,'transform');
  assert.match(task.verify,/先验证/);
  assert.ok(insight.gaps.some(x=>x.includes('操作依据')));
  assert.deepEqual(insight.opportunities.map(x=>x.kind),['use','structure']);
});

test('使用结果必须同时落在本品实拍与连续库存交集内，限制到已观察条件',()=>{
  const clip={kind:'result',role:'实拍',asset:'r',range:[2,4],text:'手转动钥匙后锁梁脱开'};
  const shot={id:'r',role:'result',location:'停车架',condition:'锁梁未受侧压',target:'锁梁',
    range:[3,5],real:true,continuous:true,fit:true,visible:true,evidence:'锁梁离开锁孔'};
  const observed=(options={},patch={})=>productInsight({facts:[{...clip,...patch}],inventory:[{...shot,...options}]})
    .opportunities.filter(x=>x.status==='observed');
  const [row]=observed();
  assert.deepEqual(row.range,[3,4]);
  assert.equal(row.condition,shot.condition);
  assert.equal(row.target,shot.target);
  assert.equal(row.claim,'performance');
  assert.deepEqual(observed({},{role:'风格参考'}),[]);
  for(const patch of [{id:'other'},{range:[4,9]},{continuous:false},{fit:false},{visible:false},{real:false},{condition:''}])
    assert.deepEqual(observed(patch),[]);
});

test('同模型历史只影响拍摄建议，低样本和非法统计不参与',()=>{
  const hint={model:'A',rows:[{signature:'transform/material',total:8,failures:5},
    {signature:'displace/geometry',total:4,failures:4},{signature:'bad',total:6,failures:9}]};
  const a=productInsight({facts},market),b=productInsight({facts,experience:hint},market);
  assert.deepEqual(a.opportunities,b.opportunities);
  assert.deepEqual(b.experience.map(x=>x.signature),['transform/material']);
  assert.match(b.experience[0].check,/简化拍法/);
});

test('实拍受阻片段匹配同条件操作后形成购买问题，不能当成效果已证实',()=>{
  const action={id:'v',location:'通勤地铁站',target:'门禁卡',condition:'背包靠背携带',role:'action',
    real:true,visible:true,fit:true,continuous:true,range:[2,5],evidence:'拉开左侧口袋'};
  const pain={...action,role:'pain',range:[0,2],evidence:'翻开大袋寻找门禁卡'};
  const tasks=patch=>productInsight({facts:[{...facts[1],role:'实拍',asset:'v',range:[3,4]}],
    inventory:[pain,{...action,...patch}]}).opportunities.filter(x=>x.kind==='friction');
  const [task]=tasks({});
  assert.equal(task.status,'hypothesis');
  assert.deepEqual(task.source,{asset:'v',range:[0,2]});
  assert.match(task.question,/寻找门禁卡/);
  assert.deepEqual(tasks({condition:'背包放在桌上'}),[]);
  assert.deepEqual(tasks({range:[0,4]}),[]);
});
