import test from 'node:test';
import assert from 'node:assert/strict';
import {direct,concept,proposals,selectRoute,shotGuide,assertSources} from '../scripts/director.mjs';
import {change} from '../scripts/workspace-model.mjs';
import {planBeats} from '../scripts/product-story.mjs';
import {grip,changePlan} from './handling-fixtures.mjs';
const assets=[{id:'sku',role:'产品外观',kind:'image'},{id:'manual',role:'使用说明',kind:'image'}];
const facts=[{kind:'structure',asset:'sku',text:'黑色锁梁'},{kind:'operation',asset:'manual',text:'钥匙转动解锁'}];
const raw={facts,unknowns:['不确定锁梁宽度'],researchGap:'尚无可核实网页'};
const market={country:'美国',language:'英语',audience:'骑车通勤者',alternative:'传统挂锁',objection:'担心卡住',expression:'bike lock',sources:[]};
const location={market:'美国',person:'骑车人',place:'停车架',trigger:'下班取车',product:'黑色车锁',light:'路灯',layout:'车架靠右',camera:'头戴相机',basis:'双手开锁',avoid:'摆拍'};
const demo={operation:'transform',outcome:'changed',support:'documented',target:'车锁',pain:'锁住无法取车',benefit:'解锁取车',destination:'锁梁打开',counterexample:'锁梁仍卡住'};
const opportunity={demo,location,fact:1};
test('新商品从使用情境走到待评审，保留真实调研缺口',()=>{
 const p={workspace:{},shots:[],assets,revision:0};
 const submit=extra=>change(p,{action:'ideas',opportunities:[opportunity],variationCount:1,...extra},{createdAt:'today',directorVersion:1});
 assert.throws(()=>submit({}),/市场/);
 assert.throws(()=>submit({market}),/导演/);
 submit({director:raw,market});
 assert.equal(p.workspace.editorial.state,'pending');
 assert.equal(p.workspace.ideas[0].script.format,'result');
 assert.equal(p.workspace.ideas[0].strategy.status,'待验证假设');
 assert.throws(()=>assertSources({...p,assets:assets.slice(0,1)}),/变化/);
});
test('本品资料不能伪装实测，参考和生成图不能成为事实',()=>{
 const d=direct(raw,assets,market);
 assert.throws(()=>proposals([{...opportunity,demo:{...demo,support:'observed'}}],d,market),/实拍/);
 for(const a of [{...assets[0],generated:true},{...assets[0],role:'风格参考'}])
   assert.throws(()=>direct(raw,[a,assets[1]],market),/本品/);
 assert.throws(()=>direct({...raw,researchGap:''},assets,market),/市场/);
});
test('按作用方法选拍法，只有关联当地来源才增加购买依据',()=>{
 const m={...market,sources:[{id:'u',url:'https://example.org',observation:'顾虑插头是否松动'}]};
 const d=direct(raw,assets,m);
 const idea={script:{demo:{...demo,target:'连接器',operation:'fit',basis:facts[1].text}}};
 const p=concept(idea,d,m),q=concept({...idea,strategy:{refs:['u']}},d,m);
 assert.equal(q.script.format,'mechanism');assert.ok(q.rank[2]>p.rank[2]);
 assert.equal(concept({...idea,script:{demo:{...demo,operation:'experience',support:'inferred'}}},d,m).script.format,'routine');
});
test('参考节拍匹配镜头职责、清单匹配实拍区间，错场景不采用',()=>{
 const pool=[...assets,{id:'ref',role:'风格参考',kind:'video',duration:5},{id:'clip',role:'实拍',kind:'video',duration:10}];
 const ref={video:'ref',range:[0,2],role:'pain',visual:'卡住不动',sound:'操作原声',cut:'拧动后停顿',why:'说明受阻',adapt:'保留转动细节'};
 const inventory=[{id:'clip',role:'action',location:location.place,target:demo.target,range:[3,6],fit:true,visible:true,continuous:true,evidence:'锁梁确实打开'}];
 const references=[ref,{...ref,role:'action',range:[2,5]}];
 assert.throws(()=>direct({...raw,references:[ref,ref]},pool,market),/重叠/);
 const director=direct({...raw,references,inventory},pool,market);
 const s={uid:'s',seconds:2,beat:{role:'action',effect:changePlan},blocking:{location:0,handling:grip,start:'锁住',end:'解锁',action:'转钥匙'}};
 const p={assets:pool,shots:[s],workspace:{director,locations:[{...location,study:{video:'ref',range:[2,4]}}],productScript:{demo}}};
 planBeats(p,{mechanism:'转动钥匙',proof:'锁扣松开',obstacle:'锁住'});
 assert.equal(s.asset,'clip');assert.equal(s.offset,3);assert.equal(selectRoute(p,s).mode,'reuse');
 assert.match(s.beat.direction.cut,/拧动后停顿/);
 p.workspace.locations[0].place='车库';assert.equal(shotGuide(p,s,'action').candidates.length,0);
});
test('连续失败换方法，实测与缺证据优先',()=>{
 const p={shots:[],workspace:{sceneReviews:['a','b'].map(asset=>({uid:'x',asset,verdict:'fail'}))}};
 const s={uid:'x',beat:{motion:true}};
 assert.equal(selectRoute(p,s).mode,'redesign');s.beat.requiresReal=true;assert.equal(selectRoute(p,s).mode,'real');
 s.beat.missing='待补证据';assert.equal(selectRoute(p,s).mode,'verify');
});
import {localResearch,directingPrompt} from '../scripts/director.mjs';
import {marketPlan} from '../scripts/market-plan.mjs';
test('按调研主题统计独立站点，同域不重复计数，未来记录无效',()=>{
 const web=(id,url)=>({id,url,title:'产品评价',observation:'担心接合后松动',topic:'objection',country:market.country,date:'2024-01-01'});
 const sources=[web('a','https://example.org/a'),web('b','https://www.example.org/b')];
 const read=()=>localResearch(marketPlan({...market,sources},[]));
 assert.equal(read().findings[1].status,'单站线索');
 sources.push(web('c','https://example.com/c'));assert.equal(read().findings[1].status,'多站线索');
 assert.ok(read().missing.includes('opening'));
 sources[2].date='2999-01-01';assert.throws(read,/日期/);
});
test('只传适用于本镜的结构和拍法，原参考布景与说明不进入提示词',()=>{
 const p={workspace:{director:direct(raw,assets,market)}};
 const s={beat:{role:'detail',reference:{visual:'参考片特有摆设',adapt:'手持平视展示轮廓'}}};
 const v=directingPrompt(p,s);
 assert.match(v,/黑色锁梁/);assert.match(v,/手持平视/);assert.doesNotMatch(v,/特有摆设|钥匙转动解锁/);
});

import {recordReview,weights,startReview} from '../scripts/product-script.mjs';
test('独立评审必须核对当前脚本所依据的产品资料',()=>{
 const p={workspace:{},shots:[],assets,revision:0};
 change(p,{action:'ideas',opportunities:[opportunity],variationCount:1,director:raw,market},{createdAt:'today',directorVersion:1});
 const row={candidateId:p.workspace.ideas[0].candidateId,countercheck:'核对锁梁与锁扣分离',evidenceAsset:'sku',outcome:'changed',demoFits:true,outcomeVisible:true,noBackfire:true,outcomeEvidence:'锁扣张开，不再卡住',scores:weights,visible:true,credible:true,feasible:true,sync:true,distinct:true,evidence:'转动后锁扣松开',fix:'保留松开瞬间'};
 const submit=()=>recordReview(p,{key:p.workspace.editorial.key,rows:[row]});
 assert.throws(submit,/绑定/);
 row.evidenceAsset='manual';
 submit();
 assert.equal(p.workspace.editorial.state,'pass');
});

import {reviewBrief,requirePass,screenBatch} from '../scripts/product-script.mjs';
import {proofShots,branchScenes,blindItems} from '../scripts/director-checks.mjs';
import {stageOf} from '../scripts/production-flow.mjs';
const scene={condition:'锁梁承受自行车侧向压力',baseline:'同一锁孔与锁舌',check:'松手后检查是否仍锁死',fallback:'只解释锁孔方向',claim:'performance'};
const use={...opportunity,candidateId:'lock',scene};
function evaluate(pool=[use],inventory=[],extra=[]){
 const p={workspace:{},shots:[],assets:[...assets,...extra],revision:0};
 change(p,{action:'ideas',opportunities:pool,variationCount:1,director:{...raw,inventory},market},{createdAt:'today',directorVersion:2});
 return p;
}
const auditRow={candidateId:'lock',countercheck:'反方向受力不能让锁舌自己弹出',baselineCheck:'确认车架和锁舌同框位置',failureTest:'出现跳接或人手提前提起则退回',evidenceAsset:'manual',outcome:'changed',demoFits:true,outcomeVisible:true,noBackfire:true,outcomeEvidence:'同一镜头从闭合到开口',scores:weights,visible:true,credible:true,feasible:true,sync:true,distinct:true,evidence:'钥匙转动时能看见锁芯',fix:'保留完整解锁过程'};
test('新商品按使用条件发散，变更收益不能沿用原用途豁免',()=>{
 assert.throws(()=>evaluate([opportunity]),/使用条件/);
 const variant={kind:'context',scene:{...scene,condition:'结冰后插入钥匙'},pain:'低温卡死',destination:'仍可转动',counterexample:'锁芯冻住',benefit:'抗冻'};
 const row={...use,conditions:[variant]};
 const p=evaluate([row]);
 assert.equal(p.workspace.feasibility.tests[0].kind,'effect');
 assert.equal(p.workspace.feasibility.tests[0].state,'pending');
 assert.throws(()=>branchScenes([{...row,conditions:[variant,variant]}]),/重复/);
});
const clip={id:'real',role:'实拍',kind:'video',duration:6};
const proof={id:'real',role:'result',condition:scene.condition,location:location.place,target:demo.target,range:[1,5],fit:true,visible:true,continuous:true,evidence:'锁舌连续弹开'};
test('实拍改变可生产性但不改变商业分，错条件、生成回执和不连续片段不放行',()=>{
 const item=(c,a=clip)=>evaluate([use],[c],[a]).workspace.demoSelection[0];
 const ready=item(proof);
 assert.equal(ready.assessment.blocked,false);
 for(const r of [item({...proof,condition:'无压力'}),item(proof,{...clip,generated:true}),item({...proof,continuous:false})]){
   assert.equal(r.assessment.blocked,true);assert.equal(ready.score,r.score);assert.ok(r.assessment.request);
 }
 const conflict={...use,candidateId:'invalid',demo:{...demo,outcome:'retained'}};
 assert.equal(evaluate([use,conflict]).workspace.demoSelection[1].score,null);
});
test('不向评审返回初筛和经验；满分照抄基准仍退回',()=>{
 const p=evaluate(),brief=reviewBrief(p,true);
 assert.equal(brief.items[0].assessment,undefined);
 assert.equal(brief.selection,undefined);
 assert.equal(blindItems([{craft:[1],rank:[4]}])[0].craft,undefined);
 recordReview(p,{key:brief.key,rows:[{...auditRow,baselineCheck:scene.baseline}]});
 assert.equal(p.workspace.editorial.state,'revise');
 assert.match(p.workspace.editorial.results[0].reasons.join(),/独立复核/);
});
test('脚本通过后仍需实拍，选择不等于可制作',()=>{
 const p=evaluate();
 recordReview(p,{key:p.workspace.editorial.key,rows:[auditRow]});
 assert.equal(p.workspace.editorial.state,'pass');
 change(p,{action:'choose',index:0},{directorVersion:2});
 assert.equal(stageOf(p,{approved:{idea:true}}).phase,'evidence');
 assert.throws(()=>requirePass(p,'draft',0),/实际结果/);
});
test('按角色复核库存范围，越界和伪实拍不放行',()=>{
 const p=evaluate([use],[proof],[clip]),item=p.workspace.ideas[0];
 const shot={asset:clip.id,seconds:2,offset:1,beat:{role:'result',range:[0,6]}};
 const check=(s,runs=[])=>proofShots(item,[s],p.assets,runs,p.workspace.director);
 assert.deepEqual(check(shot),[]);
 assert.ok(check({...shot,offset:4}).length);
 assert.ok(check(shot,[{asset:clip.id}]).length);
 assert.ok(check({...shot,beat:{...shot.beat,role:'detail'}}).length);
});
test('批次按同样规则拒绝缺失实测，评审无法用满分绕过',()=>{
 const p=evaluate(),item=p.workspace.ideas[0],b={director:p.workspace.director,market:p.workspace.market,type:'一品多创',items:[{no:1,group:0}],groups:[{need:item.need,locations:item.locations}]};
 screenBatch(b,[{...item,no:1,shots:[{seconds:2,beat:{role:'result'}}]}],assets);
 screenBatch(b,null,assets,{key:b.screening.key,rows:[{...auditRow,candidateId:'batch-1'}]});
 assert.equal(b.screening,undefined);
 assert.equal(b.screeningHistory[0].results[0].passed,false);
 assert.equal(b.screeningHistory[0].results[0].awaitingProof,true);
 assert.equal(b.campaign.requests[0].ids[0],'batch-1');
});
test('补交同条件实拍后沿用方向进入分镜，替换实拍须重审',()=>{
 const p=evaluate(),w=p.workspace;
 recordReview(p,{key:w.editorial.key,rows:[auditRow]});
 change(p,{action:'choose',index:0},{directorVersion:2});
 const signature=w.approvals.idea;
 p.assets.push(clip);
 const draft={action:'draft',inventory:[proof],shots:[{seconds:2,beat:{role:'result',effect:changePlan},blocking:{handling:grip,start:'锁住',end:'解锁',action:'转钥匙'}}]};
 assert.throws(()=>change(structuredClone(p),{...draft,inventory:[{...proof,condition:'无压力'}]}),/实拍条件/);
 change(p,draft,{directorVersion:2});
 assert.equal(p.shots[0].asset,clip.id);
 assert.equal(w.approvals.idea,signature);
 recordReview(p,{key:w.editorial.key,rows:[auditRow]});
 requirePass(p,'draft',0);
 p.shots[0].offset=2;
 assert.throws(()=>requirePass(p,'draft',0),/独立评审/);
});
test('收纳袋结构与防护效果分开，变更房间不产生新动机，盲审按编号回填',()=>{
 const p={workspace:{},shots:[],assets,revision:0};
 const shape={candidateId:'shape',fact:0,location:{...location,place:'卧室',product:'拉链收纳袋'},scene:{claim:'structure',condition:'打开袋口',baseline:'分隔线正面',check:'侧看袋口层次',fallback:'改拍端面'},demo:{operation:'display',support:'documented',outcome:'observable',target:'内层隔袋',pain:'小物件难找',benefit:'展示分区',destination:'分层可见',counterexample:'手掌挡住隔层'}};
 const protection={...shape,candidateId:'protect',fact:1,scene:{...shape.scene,claim:'performance',condition:'淋水十秒',baseline:'袋内白纸',check:'打开核对水渍'},demo:{...shape.demo,operation:'protect',outcome:'preserved',target:'袋内文件',pain:'遇雨容易打湿',benefit:'阻挡水滴',destination:'纸面干燥',counterexample:'开口漏水'}};
 const docs={...raw,unknowns:['不能确认浸泡时长'],facts:[{...facts[0],text:'双层隔袋'},{...facts[1],text:'闭合拉链，防日常泼溅'}]};
 change(p,{action:'ideas',market,director:docs,opportunities:[protection,shape,{...shape,candidateId:'copy',location:{...shape.location,place:'书房'}}],variationCount:2},{directorVersion:2});
 const w=p.workspace;
 assert.deepEqual(w.ideas.map(x=>x.candidateId),['protect','shape']);
 assert.deepEqual(w.campaign.next.map(x=>x.id),['shape']);
 assert.deepEqual(w.campaign.requests[0].ids,['protect']);
 assert.equal(w.demoSelection[2].score,null);
 assert.equal(w.ideas[1].assessment.real,false);
 const rows=[{...auditRow,candidateId:'protect',outcome:'preserved',countercheck:'水源应对准接缝',baselineCheck:'用干纸入袋',failureTest:'调换纸张即否决',outcomeEvidence:'同一文件取出复查',evidence:'说明只支持泼溅',fix:'限定水量'},
 {...auditRow,candidateId:'shape',outcome:'observable',countercheck:'检查镜头是否遮住隔断',baselineCheck:'打开时检查缝线',failureTest:'分层处被遮挡',outcomeEvidence:'双隔层同框',evidence:'外观可看见袋内层次',evidenceAsset:'sku',fix:'增加侧拍'}];
 recordReview(p,{key:w.editorial.key,rows});
 assert.equal(w.editorial.state,'pass');
 assert.equal(w.editorial.results[1].candidateId,'shape');
});

import {commercial,portfolio,productionRisk,chooseMix} from '../scripts/campaign-plan.mjs';
import {planning} from '../scripts/product-continuity.mjs';
test('商品点击假设不受镜头复杂度影响，试验来源与可拍性各自变化',()=>{
 const item=evaluate().workspace.ideas[0];
 const simple={...item.script,scene:{...scene,claim:'process',condition:'平面摆放',check:'看表面纹理'},pace:'静置',action:'展示正面'};
 const hard={...simple,scene:{...simple.scene,hazards:['hands','clearance']}};
 assert.equal(productionRisk(simple).level,'低');
 assert.equal(productionRisk(hard).level,'高');
 assert.deepEqual(commercial({...item,script:simple},[]),commercial({...item,script:hard},[]));
 const refs=[{id:'buyers',url:'https://example.org/feedback',topic:'objection'}];
 assert.ok(commercial(item,refs).score>commercial(item,[]).score);
});
test('组合选择区分投放动机、实拍储备和制作顺序，同条件补拍合并且保留独立验收',()=>{
 const make=(id,motive,score,request)=>({candidateId:id,index:id,title:'方向'+id,score,reasons:[],
   assessment:{blocked:!!request,request,real:!!request,value:{score,motive,label:motive,metric:'完播'},risk:{level:'中'}}});
 const gap={place:'玄关',condition:'湿鞋底',target:'地垫',baseline:'鞋底水珠',action:'踩过表面',check:'查看水迹',avoid:'水流出画外'};
 const rows=[make(1,'fit',92),make(2,'fit',91),make(3,'trust',89,gap),make(4,'ease',87)];
 const picked=chooseMix(rows,3,()=>false);
 assert.deepEqual(picked.map(r=>r.index),[3,1,4]);
 const c=portfolio(picked,[make(5,'problem',80,{...gap,check:'查看背面'})]);
 assert.deepEqual(c.next.map(x=>x.id),[1,4]);
 assert.deepEqual(c.requests[0].checks,['查看水迹','查看背面']);
 assert.equal(c.requests[0].priority,89);
 assert.equal(c.requests.length,1);
 assert.equal(c.motives.length,3);
 assert.equal(c.available,0);
 assert.ok(portfolio(rows.slice(0,2)).warnings.length);
 assert.equal(portfolio(rows.slice(0,2),[],true).warnings.length,0);
});
test('缺实拍不会抹去高价值创意，补件后不再重复索要',()=>{
 const p=evaluate(),w=p.workspace;
 assert.equal(planning(p).campaign.requests.length,1);
 assert.equal(planning(p).campaign.next.length,0);
 w.selected=0;w.extraProof=[proof];w.editorial.phase='draft';
 assert.equal(planning(p).campaign.requests.length,0);
 assert.equal(w.campaign.requests.length,1);
});
test('多对象换手对位场景必须独立给风险处理和否决条件',()=>{
 const task={...use,scene:{...scene,claim:'process',hazards:['clearance','hands']},
  demo:{...demo,operation:'fit',outcome:'engaged',target:'车锁与窄车架',destination:'锁梁跨过车架'}};
 const p=evaluate([task]),w=p.workspace;
 const row={...auditRow,outcome:'engaged'};
 assert.equal(w.ideas[0].assessment.risk.level,'高');
 recordReview(p,{key:w.editorial.key,rows:[row]});
 change(p,{action:'choose',index:0},{directorVersion:2});
 change(p,{action:'draft',shots:[{seconds:3,beat:{role:'action',effect:changePlan},blocking:{handling:grip,start:'握锁站在车架外',end:'锁梁跨过车架',action:'转腕对准狭窄间距后插入'}}]},{directorVersion:2});
 assert.equal(p.shots[0].beat.aiRisk.level,'高');
 const failed=structuredClone(p);
 recordReview(failed,{key:w.editorial.key,rows:[row]});
 assert.match(failed.workspace.editorial.results[0].reasons.join(),/难度高/);
 recordReview(p,{key:w.editorial.key,rows:[{...row,riskChecks:[{shot:1,plan:'从固定侧面保留锁梁端点与车架间隙',reject:'手指重叠或锁梁穿过车架'}]}]});
 assert.equal(w.editorial.state,'pass');
});
test('批量补拍单独等待，其他方向可进入原流程；补实拍必须重审且保留商业判断',()=>{
 const p=evaluate(),item=p.workspace.ideas[0];
 const b={director:p.workspace.director,market:p.workspace.market,type:'一品多创',
  items:[{no:1,group:0},{no:2,group:0}],groups:[{need:item.need,locations:item.locations}]};
 const intro=structuredClone(item);
 Object.assign(intro.script,{scene:{...scene,claim:'structure'},opening:'黑色弧线是什么',reason:'看清造型',test:'端面形状',action:'转向锁梁',after:'看见边缘',format:'detail'});
 Object.assign(intro.script.demo,{operation:'display',outcome:'observable',target:'黑色锁梁',pain:'外观不好辨认',benefit:'辨认方向',destination:'看见弧线',basis:facts[0].text});
 intro.strategy={...item.strategy,variable:'辨认弧线方向'};
 const request={...item,no:1,shots:[{seconds:2,beat:{role:'result'}}]};
 const second={...intro,no:2,shots:[{seconds:2,beat:{role:'detail',motion:false}}]};
 const row={...auditRow,candidateId:'batch-1'};
 screenBatch(b,[request,second],assets);
 const decisions=screenBatch(b,null,assets,{key:b.screening.key,rows:[row,{...row,candidateId:'batch-2',outcome:'observable',evidenceAsset:'sku',baselineCheck:'车架轮廓一直在画面中',failureTest:'弧线被挡住',countercheck:'镜像不能倒转方向'}]});
 assert.ok(decisions[0].awaitingProof&&!decisions[0].verdict);
 assert.ok(decisions[1].verdict);
 b.items[0].waitingProof=decisions[0];
 const before=decisions[0].assessment.value;
 b.director.inventory=[{...proof,real:true}];
 screenBatch(b,[{...request,shots:[{seconds:2,asset:clip.id,offset:1,beat:{role:'result',range:[1,5]}}]}],[...assets,clip]);
 assert.equal(b.screening.state,'pending');
 const checked=screenBatch(b,null,[...assets,clip],{key:b.screening.key,rows:[row]});
 assert.ok(checked[0].verdict);
 assert.deepEqual(checked[0].assessment.value,before);
 assert.equal(b.campaign.requests.length,0);
});

import {audienceBrief,rubric} from '../scripts/audience-review.mjs';
import {nextJob} from '../scripts/production-flow.mjs';
function withFootage(targets=[demo.target]){
 return {...raw,inventory:targets.flatMap(target=>['action','result'].map(role=>({...proof,role,target})))};
}
function consumerPlan(){
 const p={workspace:{},shots:[],assets:[...assets,clip],revision:0};
 change(p,{action:'ideas',opportunities:[use],variationCount:1,director:withFootage(),market},
   {directorVersion:2,semanticReview:true,authorContext:'author-1'});
 return p;
}
function assessPool(w){
 const packet=audienceBrief(w.audiencePending,w.director,w.market);
 assert.ok(!JSON.stringify(packet.items).includes('assessment'));
 const grades=Object.fromEntries(Object.keys(rubric).map((k,i)=>[k,[i===7?1:4,'独立观察画面和心理'+k]]));
 return {contextId:'reader-1',key:packet.key,rows:packet.items.map(x=>({id:x.id,
   ...(x.proofBoard?{proofRead:{visible:true,solves:true,observation:'从闭合到锁舌分离',nextStep:'车主可以开始取车'}}:{}),
   ...(x.buyerQuestion?{retention:{kept:true,why:'锁梁形态对应选购疑问'}}:{}),watch:{inference:false,route:x.demo.operation==='display'?'decision':'ritual',resultType:x.demo.operation==='display'?'position':'shape',owner:'product',benefitFrame:'锁梁弹开后可取车',driver:'control',effectKey:x.demo.operation==='display'?'弧线辨认':'锁梁开启',cause:'钥匙传动使锁舌离开锁梁',scope:x.demo.operation==='display'?'feature':'measured',mode:x.demo.operation==='display'?'objection':'outcome',moment:'下班赶车时急着开锁',change:'钥匙转动锁梁从闭合到弹开',payoff:'锁梁和锁舌的变化同框可见',burden:'natural',simplify:'保留一次完整动作即可'},path:{kind:'trust',reason:'实际操作能打消购买顾虑',claim:'本品有独立固定部件',test:x.demo.operation==='display'?'fact':'effect',reject:'展示的部件无法固定'},grades:structuredClone(grades),life:'下班锁舌顶住了，怕赶不上火车',objection:'停车棚有固定车位时不需要',swipe:'重复展示开锁超过两次就划走',visual:{opening:'锁芯特写',action:'转动钥匙',ending:'锁梁弹开'}}))};
}
test('消费者独立任务前置，拒绝作者自审和伪造引用，编辑盲审可以否决满分',()=>{
 const p=consumerPlan(),w=p.workspace;
 assert.equal(nextJob(w,'ideas'),'audience');
 assert.equal(w.ideas.length,0);
 const review=assessPool(w);
 const run=r=>change(p,{action:'audience',review:r});
 assert.throws(()=>run({...review,contextId:'author-1'}),/上下文/);
 assert.throws(()=>run({...review,rows:[{...review.rows[0],source:{id:'fake',quote:'虚假的用户好评',why:'没有资料支持这一点'}}]}),/市场依据/);
 run(review);
 assert.equal(nextJob(w,'audience'),'editorial');
 assert.equal(w.ideas[0].assessment.value.score,94);
 assert.equal(w.ideas[0].assessment.creative.score,3.25);
 assert.equal(w.ideas[0].assessment.blocked,false);
 const packet=reviewBrief(p,true);
 assert.ok(!JSON.stringify(packet).includes('赶不上火车'));
 const verdict=id=>recordReview(p,{key:packet.key,contextId:id,rows:[{...auditRow,challenge:{skip:'首屏看不到锁舌卡住',bypass:'用备用锁也能解开',visual:'镜头只拍车架没有手',decision:'rewrite'}}]});
 assert.throws(()=>verdict('reader-1'),/上下文/);
 verdict('critic-1');
 assert.equal(w.editorial.state,'revise');
 assert.equal(w.editorial.results[0].passed,false);
});
test('批量评估与编辑分开，改用新评审上下文也不能放过实拍缺口',()=>{
 const p=evaluate(),item=p.workspace.ideas[0],b={director:{...p.workspace.director,semanticReview:true},market,type:'一品多创',items:[{no:1,group:0}],groups:[{need:item.need,locations:item.locations}]};
 screenBatch(b,[{...item,no:1,shots:[{seconds:2,beat:{role:'result'}}]}],assets);
 assert.equal(b.screening.state,'audience');
 const review=assessPool({...b,audiencePending:b.screening});
 screenBatch(b,null,assets,review);
 assert.equal(b.screening.state,'pending');
 assert.equal(b.campaign.requests[0].priority,94);
 const submit=contextId=>screenBatch(b,null,assets,{contextId,key:b.screening.key,rows:[{...auditRow,candidateId:'batch-1',challenge:{skip:'看不见锁梁位置会离开',bypass:'有电控车库就不用锁',visual:'固定机位看锁梁上弹',decision:'keep'}}]});
 assert.throws(()=>submit('reader-1'),/上下文/);
 assert.equal(submit('critic-1')[0].awaitingProof,true);
});
test('生活动机由独立判断排序，视觉近似不能换房间凑数，经过序列化仍按匿名号对应',()=>{
 const p={workspace:{},shots:[],assets:[...assets,clip],revision:0};
 const pool=['寒风中接孩子','超市门口临停','拎重物要腾手'].map((pain,i)=>({...use,candidateId:'idea-'+i,
  demo:{...demo,pain,benefit:['按时接送','避免误锁','腾手拿钥匙'][i],target:['后轮','前轮','车筐'][i]}}));
 change(p,{action:'ideas',opportunities:pool,variationCount:3,director:withFootage(pool.map(x=>x.demo.target)),market},{directorVersion:2,semanticReview:true});
 const plan=JSON.parse(JSON.stringify(p)),w=plan.workspace;
 const review=assessPool(w);
 const packet=audienceBrief(w.audiencePending,w.director,w.market);
 for(const x of packet.items){
   const row=review.rows.find(r=>r.id===x.id);
   const n=pool.findIndex(y=>y.demo.pain===x.demo.pain);
   for(const k in row.grades)row.grades[k]=[n+2,x.demo.pain+'测试理由'+k];
   if(n===0)row.visual={opening:'骑车全景',action:'取出车钥匙',ending:'接孩子'};
 }
 review.rows.reverse();
 change(plan,{action:'audience',review});
 assert.deepEqual(w.ideas.map(x=>x.candidateId),['idea-2']);
 assert.equal(w.ideas[0].assessment.value.score,94);
 assert.match(w.demoSelection[1].reasons[0],/画面重复/);
 assert.match(w.demoSelection[0].reasons[0],/商业分/);
 assert.equal(nextJob(w,'audience'),'replenish');
 assert.equal(w.scouting.target-w.scouting.retained,2);
 assert.throws(()=>change(plan,{action:'choose',index:0}),/独立评审/);
});

import {briefForScout,commercialGaps} from '../scripts/creative-scout.mjs';
test('只补商业缺口，保留原稿重新评估新方向，足量后才送整组独立审核',()=>{
 const p={workspace:{},shots:[],assets:[...assets,clip],revision:0},w=p.workspace;
 change(p,{action:'ideas',opportunities:[use],variationCount:2,director:withFootage(),market},{directorVersion:2,semanticReview:true});
 change(p,{action:'audience',review:assessPool(w)});
 const kept=structuredClone(w.ideas[0]),brief=briefForScout(w);
 assert.equal(brief.missing,1);
 const second={...use,candidateId:'new',fact:0,demo:{...demo,operation:'display',target:'车架侧面',pain:'锁梁宽度不易判断',benefit:'判断放置空间',outcome:'observable',destination:'弧线全貌可见'},scene:{...scene,claim:'structure'}};
 const input={action:'replenish',key:brief.key,opportunities:[second]};
 assert.throws(()=>change(structuredClone(p),{...input,key:'old'},{authorContext:'author-2'}),/过期/);
 change(p,input,{authorContext:'author-2'});
 assert.equal(nextJob(w,'replenish'),'audience');assert.equal(w.audiencePending.items.length,1);
 assert.deepEqual(w.ideas,[kept]);
 const next=assessPool(w);
 next.rows[0].visual={opening:'车架全貌',action:'测量弧度',ending:'锁梁对照'};
 assert.throws(()=>change(structuredClone(p),{action:'audience',review:next}),/上下文/);
 next.contextId='reader-2';
 const crowdedPlan=structuredClone(p);
 change(crowdedPlan,{action:'audience',review:structuredClone(next)});
 assert.equal(nextJob(crowdedPlan.workspace,'audience'),'replenish');
 assert.deepEqual(briefForScout(crowdedPlan.workspace).full,['trust']);
 next.rows[0].path={kind:'mechanism',reason:'想先看清锁梁能覆盖的区域',claim:'弧形锁梁两端可见',test:'fact',reject:'车架遮住锁梁端点'};
 change(p,{action:'audience',review:next});
 assert.equal(nextJob(w,'audience'),'editorial');
 assert.equal(w.ideas.length,2);assert.deepEqual(w.ideas[0],kept);
 assert.equal(w.scouting.history.length,2);
 assert.equal(reviewBrief(p,true).items.length,2);
});
test('高总分也不能抵消购买动机缺口，连续重复自动暂停且不放行',()=>{
 const p=consumerPlan(),w=p.workspace;
 for(let n=0;n<3;n++){
   if(n)change(p,{action:'replenish',key:w.scouting.key,opportunities:[{...use,candidateId:'repeat-'+n}]},{authorContext:'author-1'});
   const review=assessPool(w);review.contextId='reader-'+n;
   if(!n)review.rows[0].grades.intent[0]=1;
   change(p,{action:'audience',review});
   assert.equal(w.ideas.length,0);
 }
 assert.ok(w.scouting.history[0].score>=70);
 assert.match(w.scouting.history[0].reasons.join(),/动机/);
 assert.equal(w.scouting.state,'paused');assert.equal(nextJob(w,'audience'),undefined);
 assert.equal(w.editorial,undefined);
 assert.ok(commercialGaps({insight:{grades:{switch:[4],fit:[1]}},value:{score:81}}).length);
});
test('反复编辑仍不过关时自动放弃该方向，再次挖掘，不能用上一稿的通过记录',()=>{
 const p=consumerPlan(),w=p.workspace;
 change(p,{action:'audience',review:assessPool(w)});
 for(let n=0;n<3;n++){
   const row={...auditRow,challenge:{skip:'开场无改变会划走',bypass:'备用锁就能处理',visual:'看不到锁芯如何弹出',decision:'rewrite'}};
   recordReview(p,{key:w.editorial.key,contextId:'editor-'+n,rows:[row]});
   if(n<2){
     assert.equal(nextJob(w,undefined,{review:true}),'rewrite');
     const ideas=structuredClone(w.ideas);
     ideas[0].script.reason='单独解释锁芯的作用 '+n;
     change(p,{action:'ideas',ideas},{directorVersion:2,semanticReview:true,authorContext:'author-1'});
     assert.equal(nextJob(w,'ideas'),'audience');
     const review=assessPool(w);review.contextId='recheck-'+n;
     change(p,{action:'audience',review});
     assert.equal(nextJob(w,'audience'),'editorial');
   }
 }
 assert.equal(nextJob(w,undefined,{review:true}),'replenish');
 assert.equal(w.ideas.length,0);
 assert.equal(w.ideaVerdict,undefined);
 assert.match(briefForScout(w).excluded[0].reasons.join(),/编辑复审淘汰/);
});
test('批量脚本即便编辑给满分，仍须更换缺购买理由的脚本',()=>{
 const p=evaluate([use],[proof],[clip]),item=p.workspace.ideas[0],b={director:{...p.workspace.director,semanticReview:true},market,type:'一品多创',items:[{no:1,group:0}],groups:[{need:item.need,locations:item.locations}]};
 screenBatch(b,[{...item,no:1,shots:[{seconds:2,asset:clip.id,offset:1,beat:{role:'result',range:[1,5]}}]}],[...assets,clip]);
 const review=assessPool({...b,audiencePending:b.screening});
 review.rows[0].grades.intent[0]=1;
 screenBatch(b,null,[...assets,clip],review);
 const row={...auditRow,candidateId:'batch-1',challenge:{skip:'开头信息太多容易离开',bypass:'用备用钥匙解决问题',visual:'固定镜头收进车架和锁',decision:'keep'}};
 screenBatch(b,null,[...assets,clip],{key:b.screening.key,contextId:'editor-1',rows:[row]});
 assert.equal(b.screening.state,'revise');
 assert.equal(b.screening.replenish[0].no,1);
 assert.match(b.screening.results[0].reasons.join(),/动机/);
});

test('改稿独立复评后购买动机下降，直接补稿，不能沿用高分或作者上下文',()=>{
 const p=consumerPlan(),w=p.workspace;
 change(p,{action:'audience',review:assessPool(w)});
 const row={...auditRow,challenge:{skip:'开场无改变会划走',bypass:'备用锁就能处理',visual:'看不到锁芯如何弹出',decision:'rewrite'}};
 recordReview(p,{key:w.editorial.key,contextId:'editor-revise',rows:[row]});
 const ideas=structuredClone(w.ideas);
 ideas[0].script.reason='只介绍安装过程，没有购买理由';
 change(p,{action:'ideas',ideas},{authorContext:'writer-revise'});
 assert.equal(w.editorial,undefined);
 const r=assessPool(w);
 assert.throws(()=>change(structuredClone(p),{action:'audience',review:r}),/上下文/);
 r.contextId='reader-revise';r.rows[0].grades.intent[0]=1;
 change(p,{action:'audience',review:r});
 assert.equal(nextJob(w,'audience'),'replenish');
 assert.equal(w.ideas.length,0);
 assert.equal(w.scouting.history[0].revisions[0].before,94);
 assert.match(w.scouting.history[0].reasons.join(),/动机/);
});
test('同一车锁稿纯评分跨线会派独立复核，不允许前一位重复提交或提前选稿',()=>{
 const p=consumerPlan(),w=p.workspace;
 change(p,{action:'audience',review:assessPool(w)});
 const challenge={skip:'停在锁舌太久会划走',bypass:'有车库可以不买',visual:'固定车架与锁舌同框',decision:'keep'};
 const submit=(contextId,scores)=>recordReview(p,{key:w.editorial.key,contextId,rows:[{...auditRow,challenge,scores}]});
 w.editorialHistory=[{phase:'ideas',state:'pass',scripts:[structuredClone(w.ideas[0].script)],results:[{index:0,candidateId:'lock',score:93,passed:true}]}];
 submit('desk-alpha',{...weights,hook:6,sound:3});
 assert.equal(nextJob(w,null,{review:true}),'editorial');
 assert.equal(w.editorial.disputes[0].current,84);
 assert.throws(()=>change(structuredClone(p),{action:'choose',index:0}),/独立评审/);
 assert.throws(()=>recordReview(structuredClone(p),{key:w.editorial.key,contextId:'desk-alpha',rows:[{...auditRow,challenge}]}),/上下文/);
 submit('desk-beta',weights);
 assert.equal(w.editorial.state,'pass');
});

test('缺实拍的高分方向进入独立储备，允许同需求改为有依据的结构演示',()=>{
 const p={workspace:{},shots:[],assets,revision:0},w=p.workspace;
 change(p,{action:'ideas',opportunities:[use],variationCount:1,director:raw,market},{directorVersion:2,semanticReview:true,authorContext:'author-1'});
 change(p,{action:'audience',review:assessPool(w)});
 assert.equal(w.ideas.length,0);
 assert.equal(nextJob(w,'audience'),'replenish');
 const brief=briefForScout(w);
 assert.equal(brief.missing,1);
 assert.equal(brief.reserve.length,1);
 assert.equal(w.scouting.reserve[0].assessment.value.score,94);
 assert.equal(w.scouting.reserve[0].assessment.blocked,true);
 assert.equal(brief.repair.rescue[0].id,w.scouting.reserve[0].candidateId);
 const visual={...use,candidateId:'shown',fact:0,scene:{...scene,claim:'structure'},demo:{...demo,operation:'display',outcome:'observable',benefit:'看清锁梁的形状',destination:'弧线与锁体同框'}};
 change(p,{action:'replenish',key:brief.key,opportunities:[visual]},{authorContext:'author-2'});
 const review=assessPool(w);review.contextId='reader-new';
 const changed=structuredClone(p),lost=structuredClone(review);
 lost.rows[0].retention={kept:false,why:'只给出锁梁外观没有回答开锁需求'};
 change(changed,{action:'audience',review:lost});
 assert.equal(changed.workspace.ideas.length,0);
 assert.equal(changed.workspace.scouting.reserve.length,1);
 assert.match(changed.workspace.scouting.history.at(-1).reasons.join(),/丢失原购买理由/);
 change(p,{action:'audience',review});
 assert.deepEqual(w.ideas.map(x=>x.candidateId),['shown']);
 assert.equal(w.scouting.history.at(-1).repairOf,brief.repair.rescue[0].id);
 assert.equal(w.scouting.history.at(-1).scoreDelta,0);
 assert.equal(w.scouting.repairsPending,undefined);
 assert.equal(w.scouting.reserve.length,1);
 assert.equal(nextJob(w,'audience'),'editorial');
});
test('复评包、编辑稿和镜头提示同步使用新开头和新收尾',()=>{
 const p={workspace:{},shots:[],assets:[...assets,clip],revision:0},w=p.workspace;
 const pitch={form:'story',hook:'旧开场握住车把',turn:'钥匙进入锁孔',payoff:'旧收尾离开停车场'};
 change(p,{action:'ideas',opportunities:[{...use,scene:{...scene,pitch}}],variationCount:1,director:withFootage(),market},{directorVersion:2,semanticReview:true,authorContext:'author-1'});
 change(p,{action:'audience',review:assessPool(w)});
 const row={...auditRow,challenge:{skip:'开场无改变会划走',bypass:'备用锁就能处理',visual:'看不到锁芯如何弹出',decision:'rewrite'}};
 recordReview(p,{key:w.editorial.key,contextId:'editor-1',rows:[row]});
 const ideas=structuredClone(w.ideas);
 const revision={opening:'先看锁舌闭合位置',action:'钥匙慢转露出锁芯',after:'锁梁与车架分开'};
 Object.assign(ideas[0].script,revision);
 change(p,{action:'ideas',ideas},{authorContext:'writer-new'});
 const item=audienceBrief(w.audiencePending,w.director,w.market).items[0];
 assert.equal(item.opening,revision.opening);
 assert.equal(item.scene.pitch.turn,revision.action);
 assert.equal(item.scene.pitch.payoff,revision.after);
 const review=assessPool(w);review.contextId='revised-reader';
 change(p,{action:'audience',review});
 assert.equal(reviewBrief(p,true).items[0].script.scene.pitch.hook,revision.opening);
 assert.doesNotMatch(JSON.stringify(reviewBrief(p,true).items),/旧开场|旧收尾/);
});
test('证明步骤过重且留不住人时不让商业高分直接入围',()=>{
 const p=consumerPlan(),w=p.workspace,review=assessPool(w);
 review.rows[0].watch.burden='complex';
 review.rows[0].grades.stay[0]=2;
 change(p,{action:'audience',review});
 assert.equal(w.ideas.length,0);
 assert.equal(nextJob(w,'audience'),'replenish');
 assert.match(briefForScout(w).excluded[0].reasons.join(),/简化/);
});

test('证据冲突只复核单条，其他分数保留，二次仍冲突不无限重试',()=>{
 for(const resolve of [true,false]){
  const p={workspace:{},shots:[],assets:[...assets,clip],revision:0},w=p.workspace;
  const pool=[use,{...use,candidateId:'other',demo:{...demo,target:'车架另一侧',pain:'拎包时无处腾手',benefit:'腾手取出车钥匙'}}];
  change(p,{action:'ideas',opportunities:pool,variationCount:2,director:withFootage(pool.map(x=>x.demo.target)),market},{directorVersion:2,semanticReview:true});
  const bad=r=>{r.watch.scope='local';r.path.test='illustration'};
  const initial=assessPool(w);
  bad(initial.rows[0]);initial.rows[1].grades.fit[1]='第二个方向的独特证据';
  change(p,{action:'audience',review:initial});
  assert.equal(nextJob(w,'audience'),'audience');
  const packet=audienceBrief(w.audiencePending,w.director,w.market);
  assert.equal(packet.items.length,1);
  assert.ok(!JSON.stringify(packet).includes('第二个方向的独特证据'));
  assert.notEqual(packet.key,initial.key);
  const follow=assessPool(w);
  assert.throws(()=>change(structuredClone(p),{action:'audience',review:follow}));
  follow.contextId='reader-2';
  if(!resolve)bad(follow.rows[0]);
  change(p,{action:'audience',review:follow});
  assert.equal(w.audiencePending,undefined);
  assert.equal(w.scouting.round,1);
  assert.equal(w.scouting.history.length,2);
  assert.equal(w.scouting.conflicts[0].unresolved.length,resolve?0:1);
  assert.ok(w.demoSelection.some(x=>x.assessment.insight.grades.fit[1]==='第二个方向的独特证据'));
  if(!resolve)assert.ok(w.demoSelection.some(x=>x.reasons.join().includes('承诺与证据')));
 }
});

test('修订动作与收尾同步局部示意和核验，先前的动作不会进入复评',()=>{
 const p={workspace:{},shots:[],assets:[...assets,clip],revision:0},w=p.workspace;
 const pitch={form:'story',hook:'旧开场握住车把',turn:'旧动作插入锁孔',payoff:'旧收尾离开停车场'};
 const motion={contact:pitch.turn,change:pitch.payoff,trace:'旧收尾时锁梁和车架分离',limit:'仅观察可见动作'};
 change(p,{action:'ideas',opportunities:[{...use,scene:{...scene,pitch,motion}}],variationCount:1,director:withFootage(),market},{directorVersion:2,semanticReview:true,authorContext:'author-1'});
 const first=assessPool(w);
 first.rows[0].watch.boundary='能否在受力下实际解锁';
 change(p,{action:'audience',review:first});
 const row={...auditRow,distinct:false,challenge:{skip:'开场无改变会划走',bypass:'备用锁就能处理',visual:'看不到锁芯如何弹出',decision:'rewrite'}};
 recordReview(p,{key:w.editorial.key,contextId:'editor-1',rows:[row]});
 assert.ok(w.editorial.repairs[0].redesign);
 const ideas=structuredClone(w.ideas);
 ideas[0].script.line='换一句口播但不改画面';
 assert.throws(()=>change(structuredClone(p),{action:'ideas',ideas},{authorContext:'writer-new'}),/实际动作/);
 Object.assign(ideas[0].script,{action:'近景钥匙向右转动',after:'锁梁从锁体弹出可见'});
 change(p,{action:'ideas',ideas},{authorContext:'writer-new'});
 const item=audienceBrief(w.audiencePending,w.director,w.market).items[0];
 assert.equal(item.scene.motion.contact,item.action);
 assert.equal(item.scene.motion.change,item.ending);
 assert.ok(item.scene.motion.trace.includes(item.ending));
 assert.doesNotMatch(JSON.stringify(item.scene.motion),/旧动作|旧收尾/);
});

test('保留建议低于门槛需另一人盲评，跨线才取第三份，证据不足不能投票放行',()=>{
 for(const veto of [true,false]){
  const p=consumerPlan(),w=p.workspace;
  change(p,{action:'audience',review:assessPool(w)});
  const challenge={skip:'停在锁舌太久会划走',bypass:'有车库可以不买',visual:'固定车架与锁舌同框',decision:'keep'};
  const submit=(contextId,scores)=>recordReview(p,{key:w.editorial.key,contextId,rows:[{...auditRow,challenge,scores}]});
  submit('first-editor',{...weights,hook:6,sound:3});
  assert.equal(w.editorial.state,'pending');
  assert.equal(w.editorial.disputes[0].type,'recommendation');
  assert.ok(!JSON.stringify(reviewBrief(p,true)).includes('first-editor'));
  submit('second-editor',weights);
  assert.equal(w.editorial.state,'pending');
  assert.equal(nextJob(w,null,{review:true}),'editorial');
  submit('last-editor',{...weights,proof:veto?15:19});
  assert.equal(w.editorial.state,veto?'revise':'pass');
  if(!veto)assert.equal(w.editorial.results[0].decisionScore,99);
 }
});

test('车锁高价值稿改坏后从原稿重修一次，原稿不会自动过审，也不反复回滚',()=>{
 const p=consumerPlan(),w=p.workspace;
 change(p,{action:'audience',review:assessPool(w)});
 const original=structuredClone(w.ideas[0].script);
 const challenge={skip:'停在锁舌太久会划走',bypass:'有车库可以不买',visual:'固定车架与锁舌同框',decision:'keep'};
 for(const contextId of ['desk-1','desk-2'])
  recordReview(p,{key:w.editorial.key,contextId,rows:[{...auditRow,challenge,scores:{...weights,hook:6,sound:3}}]});
 assert.equal(w.editorial.state,'revise');
 for(let n=1;n<=2;n++){
   const ideas=structuredClone(w.ideas);
   ideas[0].script.reason='只介绍锁芯结构和操作顺序'+n;
   change(p,{action:'ideas',ideas},{authorContext:'rewrite-'+n});
   const review=assessPool(w);
   review.contextId='reader-loss-'+n;review.rows[0].grades.intent[0]=1;
   change(p,{action:'audience',review});
   if(n===1){
     assert.equal(w.editorial.state,'revise');
     assert.equal(nextJob(w,'audience'),'rewrite');
     assert.deepEqual(w.ideas[0].script,original);
     assert.ok(w.editorial.repairs[0].preserve.hook);
     assert.equal(w.scouting.recoveries[0].before,94);
   }
 }
 assert.equal(w.scouting.recoveries.length,1);
 assert.equal(nextJob(w,'audience'),'replenish');
});

import {creativePlan,conceptBrief,needsDiscovery} from '../scripts/creative-plan.mjs';
import {scriptPrompt} from '../scripts/product-script.mjs';
const staged={kind:'creative',directorVersion:2,creativePipeline:1,semanticReview:true,authorContext:'researcher-1'};
const bikeTask={fact:1,operation:'transform',trigger:'末班车前回到停车架',obstacle:'锁梁顶在车架上',
  next:'松开锁梁，推车离开',objection:'备用挂锁也能用',counterexample:'仍靠旁人托起车架'};
function research(){
 const p={workspace:{},assets:structuredClone([...assets,clip]),shots:[],revision:0};
 assert.ok(needsDiscovery(p,staged));
 const director={...withFootage(),uses:[bikeTask]};
 assert.throws(()=>change(structuredClone(p),{action:'ideas',director,market,variationCount:1,opportunities:[use]},staged),/discover/);
 change(p,{action:'discover',director,market,variationCount:1},staged);
 assert.equal(nextJob(p.workspace,'discover'),'concepts');
 assert.equal(p.workspace.ideas,undefined);
 return JSON.parse(JSON.stringify(p));
}
test('新品分析生成依据明确的导演任务，自动交给脚本创作，初筛和盲审不读作者设想',()=>{
 const p=research(),w=p.workspace;
 const brief=conceptBrief(w);
 assert.equal(brief.target,1);
 assert.equal(brief.market.country,market.country);
 const card=brief.directing.assignments.find(a=>a.use===0);
 assert.equal(card.action,facts[1].text);
 assert.equal(card.takeaway,bikeTask.next);
 assert.equal(card.counterexample,bikeTask.counterexample);
 assert.equal(card.exploreResult,'shape');
 assert.ok(brief.directing.assignments.every(a=>!/^limit|^unknown/.test(a.opportunity)));
 assert.deepEqual(creativePlan(w).directing,brief.directing);
 change(p,{action:'ideas',discoveryKey:brief.key,opportunities:[{...use,use:0}]},{...staged,authorContext:'creator-1'});
 assert.equal(nextJob(w,'ideas'),'audience');
 assert.equal(w.discovery,undefined);
 const audience=audienceBrief(w.audiencePending,w.director,w.market);
 assert.equal(audience.items[0].effect.operation,'transform');
 assert.match(audience.items[0].opening,/末班车/);
 assert.match(audience.items[0].ending,/推车离开/);
 for(const contextId of [staged.authorContext,'creator-1'])
   assert.throws(()=>change(structuredClone(p),{action:'audience',review:{...assessPool(w),contextId}}),/上下文/);
 change(p,{action:'audience',review:assessPool(w)});
 assert.equal(nextJob(w,'audience'),'editorial');
 const packet=reviewBrief(p,true);
 assert.equal(packet.items[0].effect.operation,'transform');
 for(const blind of [audience,packet])assert.doesNotMatch(JSON.stringify(blind),/researcher-1|备用挂锁也能用|creator-1|assignments|实拍缺口/);
 const snapshot=JSON.stringify(w);
 assert.equal(creativePlan(w).effects[0].method,'reuse');
 assert.equal(JSON.stringify(w),snapshot);
 const script=w.ideas[0].script;
 assert.match(scriptPrompt(script,{role:'action'},false),/轮廓/);
 assert.doesNotMatch(scriptPrompt(script,{role:'action'},true),/变化幅度最大处/);
});
test('分析后不允许更换证据、数量、市场或伪造使用情境',()=>{
 const p=research();
 const submit=(fields={},input=structuredClone(p))=>change(input,{action:'ideas',discoveryKey:p.workspace.discovery.key,
    opportunities:[{...use,use:0}],...fields},staged);
 assert.throws(()=>submit({discoveryKey:'stale'}),/变化/);
 assert.throws(()=>submit({market}),/沿用/);
 assert.throws(()=>submit({variationCount:3}),/沿用/);
 assert.throws(()=>submit({opportunities:[{...use,use:1}]}),/使用情境/);
 p.assets[1].role='风格参考';
 assert.throws(()=>submit(),/变化/);
});
test('新品只有外观依据时从选购顾虑出发，不编造操作或功效',()=>{
 const p={workspace:{},assets:[assets[0]],shots:[]};
 const director={...raw,facts:[facts[0]]};
 change(p,{action:'discover',market,director,variationCount:5},staged);
 const {directing}=conceptBrief(p.workspace);
 assert.equal(directing.assignments.length,1);
 assert.equal(directing.assignments[0].operation,'display');
 assert.equal(directing.assignments[0].exploreResult,'position');
 assert.match(directing.assignments[0].goal,/结构/);
 assert.equal(directing.missing,5);
});
test('有用法时不能跳过购买问题，也不能把一种操作直接当作另一种',()=>{
 const p={workspace:{},assets,shots:[]};
 assert.throws(()=>change(p,{action:'discover',market,director:raw,variationCount:1},staged),/使用情境/);
 const fresh=research();
 const discoveryKey=fresh.workspace.discovery.key;
 const proposal={...use,use:0,demo:{...demo,operation:'protect'}};
 assert.throws(()=>change(fresh,{action:'ideas',discoveryKey,opportunities:[proposal]},staged),/演示作用/);
});
test('非局部示意也要独立判断是否解决困扰，分数高不能跳过',()=>{
 const p=research(),w=p.workspace;
 change(p,{action:'ideas',discoveryKey:w.discovery.key,opportunities:[{...use,use:0}]},staged);
 const review=assessPool(w);
 assert.equal(w.audiencePending.directionVersion,5);
 const incomplete=structuredClone(review);
 delete incomplete.rows[0].proofRead;
 assert.throws(()=>change(structuredClone(p),{action:'audience',review:incomplete}),/静音/);
 review.rows[0].proofRead.solves=false;
 review.rows[0].proofRead.nextStep='锁梁仍然卡在车架上';
 change(p,{action:'audience',review});
 assert.equal(w.ideas.length,0);
 assert.equal(nextJob(w,'audience'),'replenish');
 assert.match(w.scouting.history[0].reasons.join('，'),/购买问题/);
});
test('不同原片凑齐动作和结果仍然不能证明功效，保留待拍并补充创意',()=>{
 const p={workspace:{},assets:[...assets,clip,{...clip,id:'other-take'}],shots:[],revision:0};
 const director={...withFootage(),uses:[bikeTask]};
 director.inventory[1].id='other-take';
 change(p,{action:'discover',director,market,variationCount:1},staged);
 const w=p.workspace;
 change(p,{action:'ideas',discoveryKey:w.discovery.key,opportunities:[{...use,use:0}]},staged);
 change(p,{action:'audience',review:assessPool(w)});
 assert.equal(nextJob(w,'audience'),'replenish');
 assert.equal(w.ideas.length,0);
 assert.equal(w.scouting.reserve[0].assessment.blocked,true);
 assert.match(w.scouting.reserve[0].assessment.request.check,/同源/);
});

test('同稿编辑判断冲突独立复核，保留每次来源，盲包不透露分数和结论',()=>{
  for(const verdict of ['keep','rewrite','hard']){
    const p=consumerPlan(),w=p.workspace;
    change(p,{action:'audience',review:assessPool(w)});
    const challenge={skip:'开头交代车架太久',bypass:'带了另一把备用锁',visual:'车架与锁舌同时入画',decision:'keep'};
    const review=(contextId,overrides={})=>recordReview(p,{key:w.editorial.key,contextId,rows:[{...auditRow,challenge,...overrides}]});
    review('editor-prev',{scores:{...weights,hook:6}});
    const old=w.editorial.results[0];
    startReview(p,'ideas');
    const bad={...challenge,decision:'rewrite',concern:'pace'};
    review('editor-next',{challenge:bad,scores:{...weights,hook:5,need:5,benefit:10}});
    assert.equal(w.editorial.state,'pending');
    const packet=reviewBrief(p,true);
    assert.equal(packet.focus[0].id,'lock');
    assert.doesNotMatch(JSON.stringify(packet),/editor-prev|editor-next|开头交代车架太久/);
    review('editor-final',verdict==='hard'?{veto:'原始画面观察到动作前已解锁',challenge:{...bad,concern:'evidence'}}:
      verdict==='rewrite'?{challenge:bad}:{});
    const result=w.editorial.results[0];
    assert.equal(result.passed,verdict==='keep');
    assert.equal(result.votes.length,3);
    assert.deepEqual(result.votes.map(v=>v.context),[old.context,'editor-next','editor-final']);
    if(verdict==='hard')assert.equal(result.issue,'hard');
    else assert.equal(result.decisionScore,91);
    assert.deepEqual(w.approvals,{});
  }
});
