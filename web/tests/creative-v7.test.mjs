import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {change,digest} from '../scripts/workspace-model.mjs';
import {audienceBrief,critique} from '../scripts/audience-review.mjs';
import {checkIdeaProof,localMotion,pathOf,validateProof} from '../scripts/creative-path.mjs';
import {reviewDisputes,resolveScores,scriptPrompt,similar,requirePass,reviewBrief} from '../scripts/product-script.mjs';
import {proofShots} from '../scripts/director-checks.mjs';
import {planBeats} from '../scripts/product-story.mjs';
import {effectOptions,effectDesign} from '../scripts/effect-design.mjs';
import {historicalMatch,mixGap,visualDuplicate} from '../scripts/free-review.mjs';
import {chooseMix,portfolio} from '../scripts/campaign-plan.mjs';
import {sameDemo} from '../scripts/product-demo.mjs';
import {restoreIdeas,viewingGap} from '../scripts/creative-scout.mjs';
import {revisionLoss} from '../scripts/directing.mjs';
import {grip,changePlan} from './handling-fixtures.mjs';

// Static excerpts, no dependency on a customer's workspace or source files.
const v=JSON.parse(readFileSync(new URL('./creative-v7.fixture.json',import.meta.url)));
const {primary,secondary,reader}=v;
const current=v.idea.script;
const motion={operation:'displace',basis:secondary,contact:current.action,change:current.after,
  trace:'衣夹前蓝绒弯起，原位露白，远处仍有松绒',limit:current.limit};
function revision(legacy=false){
  const facts=[primary.demo.basis,secondary].map(text=>({kind:'operation',role:'使用说明',asset:'manual',text}));
  const {candidateId}=v.idea;
  const first={...structuredClone(v.idea),script:{...structuredClone(legacy?current:primary),reference:'none'}};
  const result={candidateId,passed:legacy,reasons:legacy?[]:['创意重复'],challenge:{decision:'rewrite'}};
  if(legacy)first.assessment={insight:{watch:reader.watch}};
  const w={director:{version:2,guided:true,semanticReview:true,facts,beats:[],inventory:[]},
    market:{country:first.locations[0].market,sources:[]},ideas:[first],
    scouting:{target:1,contexts:[],history:[{id:candidateId,...primary.demo,score:88}]},
    editorial:{phase:'ideas',state:legacy?'pass':'revise',key:'old',round:0,results:[result]},
    consumerReview:{critics:[]},approvals:{}};
  return {workspace:w,revision:0,shots:[],assets:[{role:'使用说明',kind:'image',id:'manual'}]};
}
function submit(p,extra=motion){
  const x=structuredClone(v.idea);
  x.script.reference='none';
  x.script.scene.path=structuredClone(p.workspace.ideas[0].script.scene.path);
  if(extra)x.script.scene.motion=extra;
  change(p,{action:'ideas',ideas:[x]},{authorContext:'writer-1'});
}
function assess(p,contextId='reader-1'){
  const w=p.workspace,b=audienceBrief(w.audiencePending,w.director,w.market);
  const [opening,action,ending]=reader.frames;
  const row={...reader,id:b.items[0].id,proofRead:reader.watch.proofRead,retention:reader.watch.retention,
    visual:{opening,action,ending},path:current.scene.path};
  change(p,{action:'audience',review:{contextId,key:b.key,rows:[row]}});
}
test('V7 H05 仅正文改动不会悄悄放行，旧记录显式修订后才重评',()=>{
  const p=revision(true),w=p.workspace;
  assert.throws(()=>requirePass(p,'ideas',0),/局部变化/);
  assert.equal(effectDesign(w.ideas[0],w.director).method,'verify');
  submit(p);
  assert.equal(w.audiencePending.items.length,1);
  assert.equal(w.ideaVerdict,undefined);
  const unbound=revision();
  submit(unbound,null);
  assess(unbound);
  assert.ok(unbound.workspace.audiencePending.recheck);
  assess(unbound,'reader-2');
  assert.equal(unbound.workspace.ideas.length,0);
  assert.equal(unbound.workspace.scouting.state,'search');
});
test('V7 H05 新动作核对独立依据，从复评到镜头要求、提示和验证保持一致',()=>{
  for(const basis of [primary.demo.basis,'资料里没有的操作']){
    assert.throws(()=>submit(revision(),{...motion,basis}),/操作事实/);
  }
  assert.throws(()=>submit(revision(),{...motion,change:primary.after}),/统一新增/);
  const p=revision(),w=p.workspace;
  submit(p);
  const b=audienceBrief(w.audiencePending,w.director,w.market).items[0];
  assert.equal(b.proofBoard.motionBasis,secondary);
  assert.equal(b.proofBoard.change,current.after);
  assert.equal(b.demo.destination,current.after);
  assert.equal(b.scene.path,undefined);
  assess(p);
  const x=w.ideas[0],s=x.script;
  assert.deepEqual(checkIdeaProof(x),[]);
  assert.match(x.assessment.status,/局部变化/);
  assert.equal(w.editorial.state,'pending');
  assert.equal(reviewBrief(p,true).items[0].proofBoard.change,current.after);
  assert.equal(x.need.proof,current.after);
  assert.equal(s.demo.basis,primary.demo.basis);
  assert.equal(effectDesign(x,w.director).motionBasis.text,secondary);
  assert.ok(proofShots(x,[{beat:{role:'action',effect:{expected:'stable'}}}],[]).length);
  // Simulate the selected script on a private test object without authorising production.
  const shot={uid:'shot',seconds:3,beat:{role:'action',effect:changePlan},
    blocking:{handling:grip,start:'垫脚靠近蓝绒',end:'蓝绒弯起',location:0,action:s.action}};
  const story={...p,workspace:{...w,selected:0},shots:[shot]};
  planBeats(story,x.need);
  assert.equal(shot.beat.proofFocus.change,current.after);
  assert.equal(shot.beat.localProof.phase,'contact');
  assert.deepEqual(proofShots(x,story.shots,[]),[]);
  const prompt=scriptPrompt(s,shot.beat,false);
  assert.ok(prompt.includes(current.after)&&prompt.includes(motion.trace)&&!prompt.includes(primary.after));
  assert.ok(prompt.includes(effectOptions(motion.operation).amplify));
  for(const role of ['pain','detail','action']){
    const setup=scriptPrompt(s,{role,effect:{expected:'stable',before:primary.after}},false);
    assert.ok(!setup.includes(current.action)&&!setup.includes(current.after));
  }
  const split=structuredClone(story);
  split.shots.push({uid:'end',seconds:2,beat:{role:'result',insight:motion.trace,evidence:motion.trace},
    blocking:{handling:grip,start:'蓝绒弯起',end:'蓝绒弯起',location:0,action:'停住看变化'}});
  planBeats(split,x.need);
  const end=split.shots[1].beat;
  assert.equal(end.localProof.phase,'result');
  assert.deepEqual(proofShots(x,split.shots,[]),[]);
  end.proofFocus.change=primary.after;
  assert.ok(proofShots(x,split.shots,[]).length);
  const validation={verdict:'pass',observed:'垫脚贴住蓝绒后发生弯曲',disproof:'前一拍绒毛未提前移动',illustrativeOnly:true,causal:true,disclosed:true};
  const verify=(mods={},motionAsset='manual')=>validateProof({...x,shots:story.shots},
    {evidenceAsset:'manual',motionAsset,validation:{...validation,...mods}},[],[],w.director);
  assert.deepEqual(verify(),[]);
  assert.ok(verify({},'other').length);
  for(const mods of [{causal:false},{disclosed:false},{illustrativeOnly:false}])assert.ok(verify(mods).length);
  assert.deepEqual(w.approvals,{});
});
test('非清洁品类对位与动作分开，特定尺寸、实测及功效不能降级为示意',()=>{
  const s={demo:{operation:'fit',basis:'滑扣与导带对齐',support:'documented',benefit:'能辨认扣头'},
    scene:{claim:'process',motion:{operation:'transform',basis:'下拉带头使织带折叠',contact:'带头接触织带折角',
      change:'下拉后织带沿折痕弯起',trace:'扣前折起，扣后部分不动',limit:'只示意折叠动作'}}};
  assert.ok(localMotion(s));
  const path={...current.scene.path,claim:'接触后织带向下折起'};
  assert.equal(pathOf(path,s).test,'illustration');
  for(const line of ['适配所有型号','承重达到10kg','保证不掉落','实测完全防水'])
    assert.notEqual(pathOf(path,{...s,line}).test,'illustration');
  assert.ok(!localMotion({...s,demo:{...s.demo,operation:'collect'}}));
  const plain={...s,scene:{claim:'process'}};
  assert.equal(pathOf({...path,claim:'滑扣与导带方向对齐'},plain).test,'illustration');
});
const history=id=>v.history.find(h=>h.id===id);
function row(id){
  const h=history(id);
  return {candidateId:id,demo:h,score:h.score,reasons:[],assessment:{path:{kind:h.kind},
    value:{score:h.score,motive:h.watch.driver},creative:{score:h.appeal,frames:h.frames},
    risk:{level:'中'},insight:{watch:h.watch,grades:{intent:[3],fit:[3],proof:[3],reward:[3],stop:[3]}}}};
}
test('V7 H08 失利不占位，J01 有独立购买回报才可用三段同名画面重赛',()=>{
  const old=history('H08'),r=row('J01'),a=r.assessment;
  assert.deepEqual(old.frames,r.demo.frames);
  assert.equal(historicalMatch(a,r.demo,old,similar),false);
  for(const o of [{reasons:[]},{score:95},{benefit:r.demo.benefit}]){
    assert.equal(historicalMatch(a,r.demo,{...old,...o},similar),true);
  }
  assert.equal(visualDuplicate(r,row('H08')),true);
});
test('V7 H01、H06 同拍法可竞争，重复收益只选一个',()=>{
  const a=row('H01'),b=row('H06');
  assert.equal(mixGap([a],b,5),undefined);
  const pick=rows=>chooseMix(rows,5,(x,y)=>sameDemo(x.demo,y.demo,similar));
  assert.equal(pick([a,b]).length,2);
  assert.match(portfolio([a,b]).warnings.join(),/拍法/);
  const copy=structuredClone(a);
  copy.candidateId='another';
  copy.assessment.creative.frames=['另一扇窗','换构图','不同背景'];
  assert.equal(pick([a,copy]).length,1);
});
test('V7 同稿 H03 由独立复核区分风格与硬伤，M02 跨线后仍低分',()=>{
  const [old,first,last]=v.votes.map(rows=>rows.map((x,index)=>({...x,index,evidenceKey:'unchanged'})));
  const scripts=old.map(x=>({id:x.candidateId}));
  const history=[{phase:'ideas',state:'revise',results:old,scripts}];
  const compare=rows=>reviewDisputes(history,scripts.map(script=>({script})),rows);
  const d=compare(first);
  assert.deepEqual(d.map(x=>[x.id,x.type]),[['H03','judgment'],['M02','score']]);
  assert.ok(resolveScores({...old[0],score:87},first[0],d[0]).passed);
  assert.ok(!resolveScores(last[0],first[0],d[0]).passed);
  const result=resolveScores(last[1],first[1],d[1]);
  assert.deepEqual(result.readings,[85,84,76]);
  assert.equal(result.decisionScore,84);
  assert.equal(result.passed,false);
  assert.equal(compare([{...first[0],evidenceKey:'new'}]).length,0);
  assert.equal(resolveScores(first[0],old[0]),old[0]);
  const veto={...first[0],score:99,veto:'出现新的证据反例'};
  assert.equal(resolveScores(veto,old[0]),veto);
  assert.equal(resolveScores(veto,first[0],d[0]),veto);
});
test('重复退稿须指向同组另一条的具体重合片段',()=>{
  const rows=v.votes[1].map((x,i)=>({...x,distinct:i!==0}));
  const check=()=>critique(rows,structuredClone(rows).map((x,index)=>({...x,index})),true);
  assert.throws(check,/重合段落/);
  rows[0].challenge={...rows[0].challenge,overlap:{withId:'M02',segments:['action']}};
  check();
});
test('V7 保值回退、备用稿恢复及实拍储备不继承旧审批',()=>{
  const {before,after,appealBefore,appealAfter}=v.recovery;
  const prev=row('L03'),next=row('L03');
  prev.assessment.value.score=before;next.assessment.value.score=after;
  prev.assessment.creative.score=appealBefore;next.assessment.creative.score=appealAfter;
  next.assessment.insight.grades.intent=[2];
  assert.deepEqual(revisionLoss(prev,next),v.recovery.losses);
  const r=row(v.backup.id),x={...r,script:v.backup.script};
  const w={ideas:[],approvals:{idea:'old'},ideaVerdict:{state:'pass'},
    scouting:{target:1,history:[{id:r.candidateId}],backups:[{by:v.backup.by,idea:x}]}};
  const invalid=structuredClone(w);
  delete invalid.scouting.backups[0].idea.script.scene.path;
  assert.equal(restoreIdeas(invalid,similar),false);
  assert.equal(restoreIdeas(w,similar),v.backup.restored);
  assert.equal(w.ideaVerdict,undefined);
  assert.deepEqual(w.approvals,{});
  assert.equal(w.ideas[0].candidateId,'H06');
  const low=row('M02');low.assessment.insight.grades.intent=[2];
  assert.match(viewingGap(low.assessment),/购买欲/);
  const pending=row('L05');
  pending.assessment.blocked=true;
  w.scouting.backups=[{by:'other',idea:pending}];w.ideas=[];
  assert.equal(restoreIdeas(w),false);
});
test('V7 暂存稿合回修订批次后保留各自的独立评审来源',()=>{
  const p=revision(),w=p.workspace;
  submit(p);
  const {candidateId,assessment}=row('H06');
  const carry={candidateId,script:v.backup.script,assessment};
  assessment.insight.context='saved-evaluator';
  assessment.clips=[];
  w.ideas.push(carry);
  w.scouting.history.push(structuredClone(history(candidateId)));
  w.scouting.target=2;
  const pending=w.audiencePending;
  pending.revision.carry=[carry];
  delete pending.revision.originals;
  pending.version=digest(w.ideas);
  assess(p,'reader-batch');
  const h=w.scouting.history.find(x=>x.id===candidateId);
  assert.equal(h.context,'saved-evaluator');
  assert.equal(h.revisions.at(-1).context,'saved-evaluator');
  assert.equal(h.revisions.at(-1).batchContext,'reader-batch');
  assert.equal(w.ideas.length,2);
  assert.equal(w.editorial.state,'pending');
});
