import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewTicket,wakePayload} from '../scripts/listener-brief.mjs';

const origin='http://127.0.0.1:4319';
const ticket={
  task:'job',id:'local-project',version:'latest',token:'revision',lease:'private',
  directorBrief:{facts:['操作观察']},planning:{campaign:{total:2}},
  editorialBrief:{items:[{candidateId:'example'}]},rewriteBrief:[{fix:'修改动作'}],
  creativeSkill:{name:'产品技能'},
};

test('创作上下文中已有评审结果时仍将导演依据及定向修复交给创作者',()=>{
  for(const kind of ['created','materials','brief','concepts','replenish','rewrite','storyboard']){
    const job={...ticket,kind};
    assert.equal(reviewTicket(job),undefined);
    const payload=wakePayload(origin,job);
    assert.equal(payload.origin,origin);
    assert.equal(payload.id,ticket.id);
    assert.equal(payload.directorBrief,ticket.directorBrief);
    assert.equal(payload.planning,ticket.planning);
    assert.equal(payload.editorialBrief,ticket.editorialBrief);
    assert.equal(payload.rewriteBrief,ticket.rewriteBrief);
    assert.equal(payload.isolated,undefined);
    assert.ok(!Object.hasOwn(payload,'lease'));
  }
});

test('消费者、编辑和批次盲审仅接收本次独立任务，管道和 HTTP 保持一致',()=>{
  for(const [kind,field,data] of [
    ['audience','audienceBrief',{key:'consumer'}],
    ['editorial','editorialBrief',{key:'editor'}],
    ['batch','batch',{screening:{state:'audience'}}],
    ['batch','batch',{screening:{state:'pending'}}],
  ]){
    const job={...ticket,kind,[field]:data};
    const expected={task:ticket.task,kind,isolated:true,[field]:data};
    assert.deepEqual(reviewTicket(job),expected);
    assert.deepEqual(wakePayload(origin,job),{event:'quickcut.task',...expected});
  }
  const creativeBatch={...ticket,kind:'batch',batch:{screening:{state:'revise'}}};
  assert.equal(reviewTicket(creativeBatch),undefined);
  assert.equal(wakePayload(origin,creativeBatch).creativeSkill,ticket.creativeSkill);
});
