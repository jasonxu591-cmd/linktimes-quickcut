import test from 'node:test';
import assert from 'node:assert/strict';
import {pathOf,classify,validateProof} from '../scripts/creative-path.mjs';
import {chooseMix} from '../scripts/campaign-plan.mjs';
import {commercialGaps} from '../scripts/creative-scout.mjs';
const path={kind:'mechanism',reason:'担心背包开口太窄',claim:'包口具有两段拉链',test:'fact',reject:'只有一个可用的拉头'};
const script={scene:{claim:'structure',condition:'通勤途中'},demo:{operation:'display',support:'documented',target:'背包',basis:'双拉头'}};
const verdict={verdict:'pass',observed:'两侧金属拉头均可见',disproof:'两个拉头有独立拉片'};
test('结构发现不要求替换意愿，资料核验须指向同一事实',()=>{
 const item=classify({script,shots:[]},path);
 assert.deepEqual(commercialGaps({value:{score:78},insight:{grades:{intent:[3],fit:[3]}}}),[]);
 assert.throws(()=>pathOf({...path,reject:path.claim},script));
 const row={validation:verdict,evidenceAsset:'pic'};
 assert.ok(validateProof(item,row,[],[],{}).length);
 assert.deepEqual(validateProof(item,row,[],[],{facts:[{asset:'pic',text:'双拉头'}]}),[]);
 assert.ok(validateProof(item,{...row,validation:{verdict:'fail'}},[],[],{}).length);
});
test('不同叙事形式无法绕开整批上限，保留跨轮名额',()=>{
 const rows=['story','trust','routine','mechanism','effect'].map((kind,index)=>{
   const item=classify({script:{...script,line:'比普通背包更省时间'}},{...path,kind});
   return {...item,index,score:90-index,reasons:[],assessment:{...item.assessment,value:{motive:kind},creative:{form:kind}}};
 });
 const first=chooseMix(rows,5,()=>false);
 assert.equal(first.length,2);
 assert.ok(rows.slice(2).every(r=>r.reasons.join().includes('路径已满')));
 const more=['comparison','story','story','routine'].map((kind,index)=>({...rows[index],reasons:[],assessment:{...rows[index].assessment,path:{kind}}}));
 assert.equal(chooseMix(more,3,()=>false,first).length,3);
 assert.ok(more[0].reasons.length);
});
test('对照功效需正常使用、同条件和本品连续原片，合成、越界或错用结果均拦截',()=>{
 const item=classify({script:{scene:{...script.scene,claim:'performance'},demo:{operation:'protect',target:'背包'}},
 locations:[{place:'门外'}],shots:['pain','action','result'].map((role,i)=>({asset:'v',offset:i,seconds:1,beat:{role}}))},{...path,kind:'comparison'});
 const assets=[{id:'v',kind:'video',role:'实拍',duration:3}];
 const director={inventory:item.shots.map(s=>({id:'v',range:[0,3],role:s.beat.role,location:'门外',condition:'通勤途中',target:'背包',fit:true,real:true,visible:true,continuous:true}))};
 const point=time=>({asset:'v',time});
 const v={...verdict,observed:'包内纸张淋雨后仍干燥',disproof:'无剪断或更换纸张',before:point(0),after:point(2),productBefore:point(1),outcomeTracked:true,normalUse:true,sameConditions:true};
 const check=mods=>validateProof(item,{validation:{...v,...mods}},assets,[],director);
 assert.deepEqual(check({}),[]);
 for(const mods of [{normalUse:false},{sameConditions:false},{after:point(3)},{productBefore:point(2)},{outcomeTracked:false},{verdict:'unknown'}])assert.ok(check(mods).length);
 assets[0].generated=true;assert.ok(check({}).length);
});

import {compete} from '../scripts/campaign-plan.mjs';
import {reviewDisputes} from '../scripts/product-script.mjs';
import {needsProof} from '../scripts/director-checks.mjs';
test('补稿通过商业与传播竞争替换较弱稿，不能损失原有路径或造成画面重复',()=>{
 const idea=(candidateId,kind,score)=>({candidateId,script,score,assessment:{
   path:{kind},value:{score},creative:{score:3,frames:[1,2,3].map(x=>candidateId+x)}},reasons:[]});
 const kept=[idea('A','trust',88),idea('B','trust',82),idea('C','effect',76),idea('D','routine',72)];
 const play=x=>compete([x],kept,5,()=>false).swaps;
 assert.equal(play(idea('E','trust',88))[0].replaces,'B');
 assert.equal(play(idea('F','trust',82)).length,0);
 const copy=idea('G','trust',87);
 copy.assessment.creative.frames=kept[0].assessment.creative.frames;
 assert.equal(play(copy).length,0);
 const weak=idea('H','trust',83);
 weak.assessment.creative.score=1;
 assert.equal(play(weak).length,0);
});
test('有资料的背包拉链操作可以示意，承重和连续可靠性仍需实拍',()=>{
 const action={...script,scene:{claim:'process'},demo:{...script.demo,operation:'experience',basis:'拉链沿开口移动'}};
 const item=classify({script:action,shots:[]},{...path,claim:'展示拉链操作方向'});
 assert.equal(item.assessment.path.test,'illustration');
 assert.ok(!needsProof(item.script));
 const director={facts:[{asset:'manual',kind:'operation',text:action.demo.basis}]};
 const row={validation:{...verdict},evidenceAsset:'manual'};
 assert.ok(validateProof(item,row,[],[],director).length);
 row.validation.illustrativeOnly=true;
 assert.deepEqual(validateProof(item,row,[],[],director),[]);
 for(const line of ['背满东西也不掉落','拉动顺畅不卡顿','承重达到10kg']){
   assert.ok(needsProof(classify({script:{...action,line}},path).script));
 }
 assert.equal(pathOf({...path,test:'illustration'},{...action,line:'完全防水'}).test,'physical');
});
test('同稿跨线争议复核，变更脚本、证据不足或明确否决不能靠平均分过关',()=>{
 const old={candidateId:'a',index:0,passed:true,score:90};
 const prev=[{phase:'ideas',scripts:[script],results:[old]}];
 const disputed=(reasons,s=script,score=84)=>reviewDisputes(prev,[{script:s}],[{...old,score,reasons,passed:!reasons.length}]);
 assert.equal(disputed(['总分不足 85']).length,1);
 assert.equal(disputed(['核心证据不足 16 分']).length,0);
 assert.equal(disputed(['总分不足 85'],{...script,line:'变更'}).length,0);
 assert.equal(disputed([],script,89).length,0);
});

import {shortlist} from '../scripts/product-demo.mjs';
test('排除说明不会触发功效承诺，混合句和否定形式的性能宣称仍需证据',()=>{
 const s={...script,after:'箭头指向缝线，不出现去污对照。'};
 assert.equal(pathOf(path,s).test,'fact');
 for(const after of ['不出现去污对照，但能去污','不展示测试，防水不漏','去污，不展示过程','不会打滑'])
   assert.notEqual(pathOf(path,{...script,after}).test,'fact');
 assert.equal(pathOf({...path,test:'effect'},s).test,'effect');
});
test('跨轮相似稿先竞争，强稿能替换同画面旧稿但不能重复占位',()=>{
 const demo={...script.demo,outcome:'observable',pain:'拉链位置难找',benefit:'看到结构',destination:'拉头露出',counterexample:'被遮挡'};
 const candidate=(id,score)=>({candidateId:id,script:{...script,demo},assessment:{
   value:{score,dimensions:{},gaps:[]},insight:{grades:{intent:[3],fit:[3]}},rank:[4,4,4,4],
   path,creative:{frames:['拉链','拉开',id],score:3},risk:{level:'低'},clips:[]}});
 const kept=candidate('old',82);
 const select=score=>shortlist([candidate('fresh',score)],1,(a,b)=>a===b,[],[{id:'old',...demo,frames:kept.assessment.creative.frames}],[kept]);
 assert.equal(select(88).records[0].replaces,'old');
 assert.equal(select(79).ideas.length,0);
});

import {crowded} from '../scripts/creative-path.mjs';
import {startScout,needMore,afterAudit,viewingGap} from '../scripts/creative-scout.mjs';
import {scriptPrompt} from '../scripts/product-script.mjs';
test('折叠篮局部变化示意需操作依据、独立因果和标识审核，强效果仍需实证',()=>{
 const basis='手压侧壁向内折叠';
 const motion={contact:'两手按住篮筐侧壁',change:'软边沿折线向内收起',trace:'底板保持原位不动',limit:'只展示空篮的折叠动作'};
 const s={scene:{claim:'process',motion},demo:{operation:'transform',basis,support:'documented'}};
 const raw={...path,test:'illustration',claim:'沿折线收起空篮'};
 assert.equal(needsProof(s),false);
 const item=classify({script:s,shots:[]},raw);
 assert.equal(item.assessment.path.test,'illustration');
 assert.ok(scriptPrompt(item.script,{role:'action'},false).includes(motion.trace));
 const row={validation:{...verdict,illustrativeOnly:true},evidenceAsset:'p'};
 const director={facts:[{kind:'operation',asset:'p',text:basis}]};
 const check=()=>validateProof(item,row,[],[],director);
 assert.ok(check().length);
 Object.assign(row.validation,{causal:true,disclosed:true});
 assert.deepEqual(check(),[]);
 director.facts[0].kind='structure';
 assert.ok(check().length);
 for(const line of ['实测省空间','保证承重','比普通篮子更快','省时一半'])
   assert.notEqual(pathOf(raw,{...s,line}).test,'illustration');
 const brush={scene:{claim:'process',motion:{contact:'刷头贴住桌面纸屑',change:'前排纸屑跟着刷头移动',trace:'纸屑留在刷头前方，后排未动',limit:'仅展示局部推动动作'}},
   demo:{basis:'刷头沿桌面推动纸屑',operation:'displace',support:'documented'}};
 const push={...raw,claim:'纸屑沿刷动方向移动'};
 assert.equal(pathOf(push,brush).test,'illustration');
 assert.equal(pathOf(push,{...brush,line:'彻底去除油污'}).test,'effect');
});
function idea(id,mode='outcome',score=3){
 return {candidateId:id,script:{demo:{pain:id,target:id,benefit:id}},assessment:{value:{score:88},
   path:{kind:'story'},creative:{score,frames:[id,id,id]},insight:{watch:{mode,burden:'natural'},
   grades:{intent:[4],fit:[4],stop:[3],reward:[3]}}}};
}
test('高分不能救教程或低吸引力，五条至少留两席给结果和感官变化',()=>{
 assert.match(viewingGap(idea('a','manual',4).assessment),/说明/);
 assert.match(viewingGap(idea('a','story',2.25).assessment),/吸引力/);
 const prior=['a','b','c'].map(id=>idea(id,'story'));
 prior.forEach(x=>x.assessment.path.kind='trust');
 assert.ok(crowded(prior,idea('d','story'),5));
 assert.equal(crowded(prior,idea('d'),5),false);
});
test('同商业分更强开场可挑战，终审失败恢复原稿待重新盲审',()=>{
 const old=idea('old'),next={...idea('next','story',3.5),reasons:[],score:88};
 compete([next],[old],1,()=>true);
 assert.equal(next.replaces,'old');
 const w={ideas:[next],scouting:{...startScout(1),backups:[{idea:old,by:'next'}]},
   editorial:{phase:'ideas',state:'stopped',results:[{passed:false,reasons:['弱']}]},approvals:{ideas:true}};
 assert.equal(afterAudit(w),'restored');
 assert.deepEqual(w.ideas,[old]);
 assert.deepEqual(w.approvals,{});
});
test('退稿后新方向补回历史数量算进展，原地循环仍暂停',()=>{
 const w={scouting:startScout(5)};
 for(const ids of ['abcd','abc','abce']){
   w.ideas=[...ids].map(id=>idea(id));w.scouting.round++;needMore(w);
 }
 assert.equal(w.scouting.stalls,0);
 for(let i=0;i<3;i++){w.scouting.round++;needMore(w)}
 assert.equal(w.scouting.state,'paused');
});

import {readImpact,historicalMatch,mixGap,corrections,repeatedAttempt,anchors} from '../scripts/free-review.mjs';
const impact={driver:'comfort',effectKey:'局部位移',scope:'local',cause:'刷毛触及后使纸屑向前移动',mode:'outcome'};
test('操作变化和实测不能随意换标签，真实功效另交越界依据',()=>{
 const s={demo:{operation:'displace',support:'documented'},scene:{claim:'process',motion:{
   contact:'刷毛接触散落纸屑',change:'前方屑片逐渐弯曲',trace:'未碰到的纸屑留在原处',limit:'只展示接触区变化'}}};
 assert.equal(readImpact(impact,s,{test:'illustration'}).scope,'local');
 assert.throws(()=>readImpact(impact,s,{test:'effect'}),/局部/);
 assert.throws(()=>readImpact({...impact,scope:'measured'},s,{test:'effect'}),/具体承诺/);
 assert.throws(()=>readImpact({...impact,scope:'gesture'},s,{test:'illustration'}),/握持/);
 assert.throws(()=>readImpact(impact,{...s,line:'保证彻底清除'},{test:'illustration'}),/局部/);
});
test('退稿不永久占位，换收益且提升可重赛，原样重交与在选重复仍拦截',()=>{
 const a=idea('strong').assessment;
 a.insight.watch=impact;
 a.creative.frames=['开帘','短拉','放下帘子'];
 const h={pain:'落绒',benefit:'收集',target:'浮絮',frames:['开帘','短拉','捏起'],score:64,appeal:3,
   watch:{...impact,driver:'routine'},reasons:['低分']};
 const d={pain:'保护窗帘',benefit:'帘边干净',target:'浮絮'};
 const eq=(a,b)=>a===b;
 assert.equal(historicalMatch(a,d,h,eq),false);
 assert.equal(historicalMatch(a,d,{...h,reasons:[]},eq),true);
 assert.equal(historicalMatch(a,d,{...h,watch:impact},eq),true);
 assert.equal(historicalMatch(a,h,{...h,frames:a.creative.frames},eq),true);
});
test('多个机位的同一收益不能重复入围，高分低兑现需要重评',()=>{
 const x=idea('前'),y=idea('后');
 for(const i of [x,y])i.assessment.insight.watch=impact;
 assert.match(mixGap([x],y,5),/可见结果/);
 y.assessment.insight.grades={proof:[4],intent:[4],reward:[2],stop:[4]};
 assert.match(viewingGap(y.assessment),/可见回报/);
});
test('连续失败后按历史给出纠错任务，匿名锚点不泄露旧分和结论',()=>{
 const history=['a','b'].map(id=>({id,round:2,watch:impact,score:90,appeal:4,reasons:['重复']}));
 const fix=corrections({history,stalls:2,round:2},[]);
 assert.equal(fix.tasks.length,2);
 assert.ok(fix.avoid.includes(impact.effectKey));
 assert.ok(!JSON.stringify(anchors(history)).includes('score'));
 const a=idea('c').assessment;a.insight.watch=impact;
 assert.ok(repeatedAttempt(a,history,fix));
 a.insight.watch={...impact,driver:'social'};
 assert.ok(!repeatedAttempt(a,history,fix));
});

import {directionPlan,repairPlan,attribution,repeatedStory} from '../scripts/directing.mjs';
test('局部接触允许普通物体变化，物理适配、持续效果和比较仍须实证',()=>{
 const s={demo:{operation:'displace',support:'documented'},scene:{claim:'process',motion:{
  contact:'刮板碰到台面上松散面粉',change:'粉边在刮板前方卷起',trace:'未碰到的粉末留在原处',limit:'仅示意局部移动过程'}}};
 const r={...path,test:'illustration',claim:'碰到的粉末向前挪动'};
 assert.equal(pathOf(r,s).test,'illustration');
 for(const line of ['不会碰到边框','能否碰到内壁','恢复原有光泽','始终受压','一滴不剩','比普通刮板更快'])
  assert.ok(['physical','comparison','effect'].includes(pathOf(r,{...s,line}).test));
});
test('收尾贡献和跨商品同构叙事独立审核，失败任务给出定向重构',()=>{
 const x=idea('x'),y=idea('y');
 const row={...impact,inference:false,owner:'assisted',route:'ritual',resultType:'move',benefitFrame:'面团边缘脱离案板',finish:'手拿起面团装盘'};
 assert.throws(()=>attribution({...row,finish:row.benefitFrame}));
 x.assessment.insight.watch=row;
 y.assessment.insight.watch={...row,driver:'social',effectKey:'粉末向前滚动'};
 assert.ok(repeatedStory(x,y));
 assert.ok(!directionPlan({ideas:[x]}).priority.includes('ritual'));
 assert.ok(viewingGap({...x.assessment,insight:{watch:{...row,owner:'external'}}}));
 const plan=repairPlan([x,y],[{passed:true},{passed:false,reasons:['创意重复'],fix:'换开场'}]);
 assert.equal(plan.length,1);assert.equal(plan[0].redesign,true);
});
