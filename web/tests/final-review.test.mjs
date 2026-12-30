import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {progress,validateReview,similarity,signatures,outcome,lessons,initReview,learning,visualReport} from '../scripts/final-review.mjs';
const scan={duration:4,audio:true},cuts=[2];
const step=(s,time,ms,extra={})=>progress(s,{time,index:-1,audible:true,...extra},scan,cuts,ms);
test('全片审听拒绝跳过、静音、后台中断，剪点单独计时',()=>{
 const state={done:new Set()};
 step(state,0,0,{begin:true});
 assert.throws(()=>step(state,4,200));
 assert.throws(()=>step(state,1,1000,{audible:false}));
 assert.throws(()=>step(state,3,3100));
 for(let t=1;t<=4;t++)step(state,t,t*1000);
 assert.deepEqual([...state.done],[-1]);
 assert.throws(()=>step(state,2.25,5000,{begin:true,index:0}));
 step(state,1.35,6000,{begin:true,index:0});
 step(state,2.65,7300,{index:0});
 assert.deepEqual([...state.done],[-1,0]);
});
test('不允许缺失听音、未定位剪点或无依据退回',()=>{
 const item={status:'pass',picture:'画面无穿帮',sound:'口播与画面同步',played:true,cuts:[{time:2,note:'没有跳帧或断音',replayed:true}]};
 assert.equal(validateReview({cuts},scan,item).status,'pass');
 for(const delta of [{cuts:[]},{sound:''},{played:false},{status:'fail'},{cuts:[{...item.cuts[0],time:3}]}])
   assert.throws(()=>validateReview({cuts},scan,{...item,...delta}));
 assert.throws(()=>validateReview({cuts},{audio:false},item));
 assert.equal(validateReview({cuts},scan,{...item,status:'fail',fix:'第二秒需重新断句'}).status,'fail');
});
test('视觉签名识别亮度微调、错位与重排，纯色不算一致证据',()=>{
 const pixels=Uint8Array.from({length:720},(_,i)=>i*13%200);
 const a=signatures(pixels),b=signatures(pixels.map(v=>v+10));
 assert.equal(similarity(a,b).level,'block');
 assert.equal(similarity(a,[null,...b]).seconds,5);
 assert.equal(similarity(a,b.toReversed()).percent,100);
 assert.equal(similarity(a,signatures(new Uint8Array(720))).level,'ok');
 assert.equal(similarity(a,a.map(([x,y])=>[~x,~y])).level,'ok');
});
test('批次未交齐不能放行，反馈按产品隔离',async()=>{
 const db=new DatabaseSync(':memory:');initReview(db);
 const report=await visualReport(db,{n:5,items:[]});
 assert.equal(report.pass,false);assert.equal(report.missing.length,5);
 assert.deepEqual(learning(db,'A'),[]);db.close();
});
test('相同产品按来源、市场、周期、对照组及模板隔离，低样本不选优',()=>{
 const a=outcome({market:'PH',cohort:'A',source:'TK',days:7,views:2000,clicks:100,orders:10});
 assert.throws(()=>outcome({...a,orders:101}));
 for(const delta of [{days:3},{market:'MX'},{source:'other'},{cohort:'B'},{template:'V2'}])
   assert.equal(lessons([a,{...a,...delta}]).length,2);
 assert.match(lessons([a,{...a,orders:1}])[0].hypothesis,/仅作记录/);
 const group=lessons([a,{...a,orders:20}])[0];
 assert.match(group.hypothesis,/复测/);assert.equal(group.ranked[0].orderRate,.01);
});
test('要求口播的成片不允许静音放行',()=>{
 const item={status:'pass',played:true,silent:true,cuts:[],sound:'全片缺少人声',picture:'画面动作正常'};
 assert.throws(()=>validateReview({cuts:[],audioPlan:'voice'},{audio:true,quiet:true},item));
 assert.equal(validateReview({cuts:[],audioPlan:'silent'},{audio:false},item).status,'pass');
});
