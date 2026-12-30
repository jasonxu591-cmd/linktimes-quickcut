import test from 'node:test';
import assert from 'node:assert/strict';
import { craftView, creativeBrief, recordCraft } from '../scripts/creative-review.mjs';
import { signatures } from '../scripts/workspace-model.mjs';

function fixture(){
  const plan={workspace:{ideas:Array.from({length:5},(_,i)=>({title:'创意'+i,detail:'独立方向'}))},
    shots:['a','b'].map(uid=>({uid,seconds:2,asset:'raw',cue:'演示'})),
    assets:[{id:'p',role:'产品外观',kind:'image'},{id:'r',name:'参考',role:'风格参考',kind:'video',duration:6},
      {id:'raw',role:'实拍',kind:'video',duration:8}]};
  const film={duration:4,revision:'a',clips:[{uid:'a',start:0,end:2},{uid:'b',start:2,end:4}]};
  return {plan,film,view:()=>craftView(plan,{},film),write:u=>recordCraft(plan,{},film,'',[u])};
}

test('新产品无个人技能，五个方向分别继承参考，不能把参考当事实',()=>{
  const {plan,write,view}=fixture();
  assert.deepEqual(creativeBrief(plan,{}).product,['p']);
  assert.deepEqual(creativeBrief(plan,{}).references,['r']);
  const lesson={text:'看见锁扣闭合',observed:'单手合盖',intent:'直观',applies:'有卡扣',
    vary:'背景',avoid:'声称防漏',generate:'露出扣件',edit:'合上后再切',test:'能看见闭合',fix:'换近景',range:[1,3]};
  assert.throws(()=>write({lesson:{...lesson,range:[1,7]},sample:'r',reason:'演示'}));
  for(let idea=0;idea<5;idea++) write({lesson,sample:'r',reason:'方向'+idea,idea});
  for(let i=0;i<5;i++){
    plan.workspace.selected=i;
    assert.deepEqual(view().filter(r=>r.sample).map(r=>r.reason),['方向'+i]);
  }
  assert.equal(fixture().view().some(r=>r.sample),false);
});

test('改稿按镜头复核，保留失败原因，工程字幕变更不沿用旧结论',()=>{
  const {plan,film,view,write}=fixture();
  const before=signatures(plan);
  const row={id:'identity',shots:[0],stage:'script',verdict:'pass',evidence:'明确展示锁扣'};
  write(row);
  assert.deepEqual(signatures(plan),before);
  const status=stage=>view().find(r=>r.id===row.id).checks[stage].status;
  assert.equal(status('film'),'pending');
  plan.shots[1].cue='新结尾';
  assert.equal(status('script'),'pass');
  const review={...row,stage:'film',range:[0,1]};
  assert.throws(()=>write({...review,range:[2,3]}));
  assert.throws(()=>write({...review,evidence:''}));
  write({...review,verdict:'fail',cause:'字幕遮挡',fix:'上移字幕',evidence:'锁扣不可见'});
  film.revision='b';
  assert.equal(status('film'),'stale');
  write(review);
  assert.equal(status('film'),'pass');
  assert.equal(view().find(r=>r.id===row.id).memory[0].fix,'上移字幕');
  plan.shots[0].cue='更改动作';
  assert.equal(status('script'),'stale');
  assert.equal(status('film'),'stale');
  plan.shots.shift();
  assert.throws(()=>write({...review,shots:undefined}));
});
