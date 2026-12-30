import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
process.env.WORKFLOW_ARCHIVE=mkdtempSync(join(tmpdir(),'qc-recipes-'));
const {recipe,variation,checkSlots,inLibrary,expandRecipe,profile,comparePair,audit}=await import('../scripts/production-recipe.mjs');
const script={opening:'why here',line:'one two three',demo:{operation:'press',outcome:'flat',target:'shirt',counterexample:'wrinkles'}};
const shots=['pain','action','result'].map((role,i)=>({uid:'s'+i,asset:'a',blocking:{location:'home'},seconds:2,offset:i*2,beat:{role,demoProof:i===2,requiresReal:i===1,source:i===2?'s1':undefined}}));
const plan={workspace:{productScript:script},assets:[{id:'a',kind:'video',role:'实拍',duration:12}],shots};
const film={revision:'v',cues:[],clips:shots.map(({uid},i)=>({uid,start:i*2,end:i*2+2,speed:1,offset:0}))};
const t=recipe(plan,film,'p','shirt',{a:'hash'});
test('模板固定证明、实拍与连续区间',()=>{
  checkSlots(t,{shots,script});
  for(const key of ['requiresReal','demoProof']){
    const copy=structuredClone(shots);copy[key==='requiresReal'?1:2].beat[key]=false;
    assert.throws(()=>checkSlots(t,{shots:copy,script}));
  }
  const copy=structuredClone(shots);copy[2].offset++;
  assert.throws(()=>checkSlots(t,{shots:copy,script}));
  assert.throws(()=>checkSlots(t,{shots,script:{demo:{...script.demo,target:'glass'}}}));
  assert.throws(()=>recipe(plan,{...film,clips:film.clips.slice(1)},'p','shirt',{}));
  assert.equal(variation(6,'组合裂变',t).sequence,2);
});
test('复用需导入，越界拒绝',()=>{
  const a={id:'a',library:{key:t.key,ranges:[[0,2],[2,4],[4,6]]}};
  assert.equal(inLibrary(a,5,2),false);
  assert.throws(()=>expandRecipe(t,{},[]));
  assert.deepEqual(expandRecipe(t,{},[a]).shots.map(s=>s.offset),[0,2,4]);
});
test('改名、近似入点、母版重复与全量两两审查',()=>{
  const p=profile(1,shots.map(s=>({...s,asset:'b',offset:s.offset+.01})),script,[{id:'b',contentHash:'hash'}]);
  assert.equal(audit([p],'组合裂变',t.baseline).blocked,1);
  const r=audit(Array.from({length:16},(_,i)=>({...p,no:i})));
  assert.equal(r.pairs,120);assert.equal(r.blocked,120);assert.equal(r.flags.length,100);
});
test('单变量和组合变化分别判断',()=>{
  const a=t.baseline,b={...a,no:2,voice:'different',line:'anotherline'};
  assert.equal(comparePair(a,b,'口播测试'),undefined);
  assert.equal(comparePair(a,{...b,spans:b.spans.toReversed()},'口播测试').level,'block');
  const c={...a,spans:[['other',0,2],...a.spans.slice(1)]};
  assert.equal(comparePair(a,c,'开场测试'),undefined);
  assert.equal(comparePair(a,c,'组合裂变').level,'block');
  assert.notEqual(comparePair(a,{...c,opening:'totally new'},'组合裂变')?.level,'block');
});
test('独立临时批次 API，拒绝旧版本和无效模板',async()=>{
  const {batchApi}=await import('../scripts/batches.mjs');
  async function call(input){
    let out;
    await batchApi({method:input?'POST':'GET',headers:{origin:'local'}},{},new URL('http://localhost/api/batches'),
      {origin:'local',send:(_,code,data)=>{out={code,data}},readJson:async()=>input,snapshot:()=>({token:'changed'})});
    return out;
  }
  assert.deepEqual((await call()).data.recipes,[]);
  const i={action:'create',type:'一品多创',mode:'样片审核',n:5,title:'测试',brief:'纯文字测试'};
  assert.notEqual((await call({...i,recipe:'no'})).code,200);
  assert.notEqual((await call({action:'freeze',token:'old'})).code,200);
  const {data:b}=await call(i);
  assert.ok(b.id,JSON.stringify(b));
  const report=await call({action:'audit',id:b.id,rev:b.rev});
  assert.equal(report.data.complete,false);
});
test('同轮保留高分稿，下一组重新检查已录用稿',async()=>{
 const {reviewVariants}=await import('../scripts/production-recipe.mjs');
 const item={shots:shots.map(s=>({...s,asset:'other'})),script:{...script,opening:'new hook'}};
 const b={recipe:t,items:[],variation:'组合裂变'};
 const rows=[1,2].map((no,index)=>({index,score:80+no,passed:true,reasons:[]}));
 reviewVariants(b,[{...item,no:1},{...item,no:2}],[],rows);
 assert.deepEqual(rows.map(r=>r.passed),[false,true]);
 b.items.push({id:'child',fingerprint:profile(2,item.shots,item.script,[])});
 const next=[{index:0,passed:true,reasons:[]}];
 reviewVariants(b,[{...item,no:6}],[],next);
 assert.match(next[0].reasons[0],/第 2 条/);
});
test('启动时恢复已授权的设计待办，装配中断转人工检查，不碰暂停批次',async()=>{
  const {batchApi,recoverBatches}=await import('../scripts/batches.mjs');
  const {archive,webRoot}=await import('../scripts/project-status.mjs');
  const {digest}=await import('../scripts/workspace-model.mjs');
  const {taskFor}=await import('../scripts/agent-queue.mjs');
  const {DatabaseSync}=await import('node:sqlite');
  assert.equal(archive,process.env.WORKFLOW_ARCHIVE);
  const db=new DatabaseSync(join(webRoot,'..','.workflow','batches',digest(archive),'data.sqlite'));
  const snapshot=()=>({token:'metadata-only',plan:{assets:[]}});
  const ids=[];
  for(const paused of [true,false]){
    let b;
    await batchApi({method:'POST',headers:{origin:'local'}},{},new URL('http://localhost/api/batches'),
      {origin:'local',send:(_,code,data)=>{assert.equal(code,200);b=data},readJson:async()=>({action:'create',title:'恢复'+paused,n:2,mode:'精细审核',type:'一品多创',brief:'文字流程'}),snapshot});
    Object.assign(b,{paused,phase:'制作',scope:{localOnly:true},items:[{no:1,state:'待设计'},{no:2,state:'装配中'}]});
    db.prepare('UPDATE batches SET body=? WHERE id=?').run(JSON.stringify(b),b.id);
    ids.push(b.id);
  }
  recoverBatches(snapshot);
  const first=taskFor(ids[1]);assert.equal(first.kind,'batch');
  recoverBatches(snapshot);
  assert.equal(taskFor(ids[1]).task,first.task);
  assert.ok(!taskFor(ids[0]));
  assert.equal(JSON.parse(db.prepare('SELECT body FROM batches WHERE id=?').get(ids[1]).body).items[1].state,'异常');
  db.close();
});
