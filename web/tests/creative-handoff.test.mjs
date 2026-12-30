import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

test('新品自动判断从资料分析派发导演任务，再派发独立审核，不生成素材或代用户确认',{timeout:20000},async t=>{
  const archive=mkdtempSync(join(tmpdir(),'qc-creative-'));
  const env={...process.env,WORKFLOW_ARCHIVE:archive,LINKTIMES_QUICKCUT_PORT:'0'};
  delete env.LINKTIMES_QUICKCUT_AGENT_URL;
  const child=spawn(process.execPath,[fileURLToPath(new URL('../scripts/dashboard.mjs',import.meta.url))],
    {env,stdio:['ignore','pipe','inherit']});
  t.after(async()=>{
    if(child.exitCode===null){
      const close=once(child,'close');
      child.kill();
      await close;
    }
    rmSync(archive,{recursive:true,force:true});
  });
  const origin=String((await once(child.stdout,'data'))[0]).match(/http:\/\/127.0.0.1:\d+/)[0];
  const post=async(path,body,status=200)=>{
    const r=await fetch(origin+path,{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await r.json();
    assert.equal(r.status,status,data.error);
    return data;
  };
  const {project,directory}=await post('/api/projects',{title:'通勤背包',kind:'auto',brief:'菲律宾 TK 带货，先提供一个方向'},201);
  assert.equal(project.creativePipeline,1);
  const {id}=project;
  const page='/api/workspace?id='+encodeURIComponent(id);
  const read=async()=>(await fetch(origin+page)).json();
  const agent='/api/workspace?action=agent';
  const claim=()=>post(agent,{id,action:'continue'});
  const submit=({task,lease},contextId,change)=>post(agent,{id,action:'result',task,lease,contextId,message:'已核对',change});
  // Only a metadata fixture. No image or media is created.
  writeFileSync(join(directory,'edit-plan.json'),JSON.stringify({version:1,workspace:{},revision:0,shots:[],voice:'',landscape:false,
    assets:[{id:'manual',kind:'image',role:'待分类',name:'guide.png'}]}));
  await post(page+'&action=change&token='+(await read()).token,{action:'role',asset:'manual',role:'使用说明'});
  const skill=await post('/api/skills',{action:'create',name:'通勤观察',goal:'从手上正拿着的物品找动作约束'});
  const first=await read();
  await post(page+'&action=skill&token='+first.token,{page:'assets',task:first.agent.task,skill:skill.id,revision:skill.revision});
  const intake=await claim();
  assert.equal(intake.creativeSkill.name,'通勤观察');
  assert.equal(intake.kind,'materials');
  assert.equal(intake.directorBrief.phase,'discover');
  assert.equal(intake.directorBrief.directing,undefined);
  const market={country:'菲律宾',language:'菲律宾语',audience:'通勤族',alternative:'放在包内',objection:'担心拿取麻烦',expression:'bag',sources:[]};
  const task={fact:1,operation:'experience',trigger:'排队上车时出示车卡',obstacle:'一手拎着购物袋',next:'掏出车卡上车',
    objection:'已有外套衣兜',counterexample:'仍需放下购物袋'};
  const director={facts:[{kind:'structure',asset:'manual',text:'背包外侧有独立插袋'},{kind:'operation',asset:'manual',text:'从侧面插袋直接取物'}],
    uses:[task],unknowns:['口袋开口宽度未知'],researchGap:'没有独立本地资料'};
  await submit(intake,'host-analysis',{action:'discover',variationCount:1,market,director});
  const pending=await read();
  assert.equal(pending.planning.creative.insight.opportunities[0].trigger,task.trigger);
  assert.equal(pending.approved.idea,false);
  assert.equal(pending.creativeBrief.director.phase,'concepts');
  assert.equal(pending.flow.phase,'concepts');
  const writer=await claim();
  assert.equal(writer.kind,'concepts');
  assert.equal(writer.creativeSkill.name,'通勤观察');
  const brief=writer.directorBrief;
  assert.equal(brief.phase,'concepts');
  assert.equal(writer.creativeBrief.director.phase,brief.phase);
  assert.equal(brief.directing.assignments.find(a=>a.use===0).takeaway,task.next);
  const location={market:market.country,person:'通勤者',place:'公交车站',trigger:task.trigger,product:'通勤背包',light:'晨光',
    layout:'背包靠右',camera:'侧面近拍',basis:'从插袋取物',avoid:'摆拍'};
  const demo={operation:'experience',outcome:'observable',support:'documented',target:'侧插袋',pain:task.obstacle,
    benefit:'拿卡时不用翻主袋',destination:'从侧袋拿出车卡',counterexample:task.counterexample};
  const scene={condition:'卡片预先放在外袋',baseline:'购物袋保持在左手',check:'检查是否偷偷换手',fallback:'只展示插袋位置',claim:'process',
    pitch:{form:'story',hook:'到站时左手还拎着一袋菜',turn:'从侧面插袋拿出交通卡',payoff:'拿到车卡，左手还提着袋子'}};
  await submit(writer,'host-author',{action:'ideas',discoveryKey:brief.key,opportunities:[{candidateId:'side',fact:1,use:0,location,demo,scene}]});
  const review=await claim();
  assert.equal(review.kind,'audience');
  assert.equal(review.directorBrief,undefined);
  assert.equal(review.planning,undefined);
  assert.equal(review.creativeSkill,undefined);
  assert.equal(review.audienceBrief.items[0].opening,scene.pitch.hook);
  assert.equal(review.audienceBrief.items[0].effect.operation,'experience');
  assert.doesNotMatch(JSON.stringify(review),/已有外套衣兜|host-analysis|host-author/);
  const end=await read();
  assert.equal(end.plan.shots.length,0);
  assert.equal(end.approved.idea,false);
});
