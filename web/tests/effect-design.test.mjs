import test from 'node:test';
import assert from 'node:assert/strict';
import {effectOptions,effectReview,effectDesign} from '../scripts/effect-design.mjs';

const scene={claim:'process',condition:'收纳篮在稳定桌面',baseline:'篮壁展开高于抽屉边',check:'核对桌沿和篮壁的相对位置',
  motion:{contact:'握住篮框两侧向下按',change:'两边折缝随手向内收拢',trace:'底板在桌面上的位置不变',limit:'仅示意折叠方式'}};
const basis='双手沿侧壁折痕折叠';
const director={facts:[{kind:'operation',role:'使用说明',asset:'manual',text:basis}]};
const demo={operation:'transform',basis,support:'documented',pain:'收纳占空间',target:'折叠篮',outcome:'changed',
  destination:'侧壁收拢',benefit:'用后可压低收纳',counterexample:'底板被挪走'};
const item={locations:[{place:'客厅'}],script:{demo,scene},assessment:{value:{score:99}}};
const clip={id:'take',role:'action',location:'客厅',condition:scene.condition,real:true,target:demo.target,
  fit:true,continuous:true,visible:true,range:[2,6]};

test('八类产品操作有不同的效果检验和可见放大方法，缺说明时兼容旧稿',()=>{
 const rows='display fit transfer collect displace transform protect experience'.split(' ').map(effectOptions);
 for(const key of ['contrast','amplify','alternative'])assert.equal(new Set(rows.map(r=>r[key])).size,8);
 assert.equal(effectDesign({script:{demo}}),undefined);
 assert.equal(effectReview({}),undefined);
 assert.equal(effectOptions('constructor'),undefined);
});
test('局部示意交给盲审时只带设计与反证，改稿后按最强承诺重判',()=>{
 const before=structuredClone(item);
 const plan=effectDesign(item,director);
 assert.equal(plan.evidence,'illustration');
 assert.equal(plan.basis.asset,'manual');
 assert.equal(plan.beats.action,scene.motion.contact);
 assert.equal(plan.beats.after,scene.motion.change);
 assert.equal(plan.beats.trace,scene.motion.trace);
 assert.ok(plan.alternatives.includes(demo.counterexample));
 assert.match(plan.amplify,/轮廓/);
 assert.doesNotMatch(JSON.stringify(effectReview(item)),/score|manual|risk|experience|method|clips/);
 assert.deepEqual(item,before);
 const revised={...item,script:{...item.script,line:'实测节省一半空间',scene:{...scene,path:{kind:'trust',test:'illustration',claim:'两个侧壁向内收拢',reject:'只有一边在动则作废'}}}};
 assert.equal(effectDesign(revised,director).method,'request');
});
test('依据缺失或新用途仅安排核对，不直接宣称效果也不强制补拍',()=>{
 for(const role of ['风格参考','可剪素材']){
   const d={facts:[{...director.facts[0],role}]};
   assert.equal(effectDesign(item,d).method,'verify');
 }
 const unknown={...item,script:{...item.script,demo:{...demo,support:'inferred'}}};
 assert.equal(effectDesign(unknown,director).evidence,'hypothesis');
 assert.equal(effectDesign(unknown,director).method,'verify');
 assert.equal(effectDesign(item,{}).basis,undefined);
});
test('同类模型历史调整拆段，不能把拍摄风险误判成实测缺口',()=>{
 const plan=effectDesign(item,director);
 assert.equal(plan.method,'motion');
 const history={model:'M',rows:[{signature:plan.risk.signature,total:8,failures:6}]};
 const split=effectDesign(item,{...director,experience:history});
 assert.equal(split.risk.experience.delta,2);
 assert.equal(split.method,'split');
 assert.deepEqual(split.gaps,[]);
 assert.match(split.checks.at(-1),/保持连续/);
 assert.equal(effectDesign(item,{...director,inventory:[clip],experience:history}).method,'reuse');
});
test('静态特征不强制动态化，只有匹配细节可替代静帧',()=>{
 const fact={kind:'structure',role:'产品外观',text:'背包两侧有独立插袋',asset:'photo'};
 const bag={...item,script:{demo:{...demo,target:'背包插袋',operation:'display',basis:fact.text,destination:'两侧插袋同框',outcome:'observable'},
   scene:{claim:'structure',baseline:'背包正面',check:'核对开口位置',condition:'背包平放'}}};
 assert.equal(effectDesign(bag,{facts:[fact]}).method,'still');
 const detail={...clip,id:'detail',target:'背包插袋',role:'detail',range:undefined,condition:undefined};
 assert.equal(effectDesign(bag,{facts:[fact],inventory:[detail]}).method,'reuse');
 assert.equal(effectDesign(bag,{facts:[fact],inventory:[{...detail,visible:false}]}).method,'still');
});
test('实际变化需匹配地点、条件和连续同源动作，比较还需独立的正常对照',()=>{
 const measure={...item,script:{...item.script,scene:{...scene,claim:'performance',motion:undefined}}};
 const result={...clip,role:'result',range:[5,8]};
 const design=(inventory,x=measure)=>effectDesign(x,{...director,inventory});
 assert.equal(design([clip,result]).method,'reuse');
 assert.equal(design([clip,{...result,range:[6,9]}]).method,'reuse');
 for(const diff of [{id:'other'},{real:false},{generated:true},{instructionsOnly:true},{pendingRun:'draft'},{range:[8,10]},{continuous:false},{visible:false},{fit:false},
   {condition:'其他条件'},{location:'厨房'},{target:'其他商品'},{range:[0,1]}]){
   assert.equal(design([clip,{...result,...diff}]).method,'request');
 }
 const pair={...measure,script:{...measure.script,format:'comparison'}};
 assert.equal(design([clip,result],pair).evidence,'comparison');
 assert.equal(design([clip,result],pair).method,'request');
 assert.equal(design([clip,result,{...clip,role:'pain'}],pair).method,'request');
 assert.equal(design([clip,result,{...clip,role:'pain',id:'control'}],pair).method,'reuse');
});
test('旧稿缺证据字段时只提示核验，不抛错也不能下调证据等级',()=>{
 for(const path of [{},{kind:'trust',test:'effect'},{kind:'trust',test:'fact',claim:'过短',reject:'反例'},'bad']){
   const copy={...item,script:{...item.script,scene:{...scene,path}}};
   assert.equal(effectDesign(copy,director).method,'verify');
   assert.equal(effectDesign(copy,director).evidence,'hypothesis');
   assert.match(effectReview(copy).boundary,/待验证用途/);
 }
 assert.equal(effectDesign(item,null).method,'verify');
});
test('实拍区间覆盖真实过程才是连续候选，不凭同一文件名推定连续',()=>{
 const measure={...item,script:{...item.script,scene:{...scene,claim:'performance',motion:undefined}}};
 const result={...clip,role:'result',range:[10,14]};
 assert.equal(effectDesign(measure,{...director,inventory:[clip,result]}).method,'request');
 const span={...clip,role:'detail',range:[4,12]};
 assert.equal(effectDesign(measure,{...director,inventory:[clip,result,span]}).method,'reuse');
});
test('创作者可见辅助动作前的购买收益，独立审稿不继承上次判断',()=>{
 const watch={owner:'assisted',benefitFrame:'篮壁降低到抽屉下沿',finish:'由家人拉开抽屉再放入'};
 const candidate={...item,assessment:{insight:{watch}}};
 const result=effectDesign(candidate,director);
 assert.equal(result.beats.beforeFinish,watch.benefitFrame);
 assert.equal(result.beats.finish,watch.finish);
 assert.deepEqual(effectReview(candidate),effectReview(item));
 watch.owner='external';
 assert.equal(effectDesign(candidate,director).method,'verify');
});
