import {creativePlan} from './creative-plan.mjs';
import {recordMotion} from './generation-experience.mjs';
// Reuse dated observations only. They never become approvals or efficacy evidence.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {mediaFile} from './story-media.mjs';

const hash=v=>createHash('sha256').update(v).digest('hex');
export function original(plan,a){
  return a&&!a.pendingRun&&!a.generated&&
    !plan.workspace.runs?.some(r=>r.asset===a.id);
}
export function identity(dir,plan){
  const images=plan.assets.filter(a=>a.role==='产品外观'&&a.kind==='image'&&original(plan,a));
  if(!images.length)return;
  try{
    const keys=images.map(a=>a.contentHash||hash(readFileSync(mediaFile(dir,a.id).path)));
    return hash(JSON.stringify([...new Set(keys)].sort()));
  }catch{return undefined}
}
export function rememberProduct(db,dir,id,plan){
  recordMotion(db,plan);
  const product=identity(dir,plan),w=plan.workspace;
  const entries=[];
  for(const t of w.feasibility?.tests||[]){
    const d=t.decision;
    if(!d||t.state==='pending')continue;
    const asset=plan.assets.find(a=>a.id===d.asset);
    if(d.asset&&(!original(plan,asset)||!['产品外观','使用说明','实拍'].includes(asset.role)))continue;
    entries.push({type:t.state,condition:t.condition,source:asset?.name,role:asset?.role,range:d.range,
      observation:d.observation,reason:d.reason,limit:d.limit});
  }
  for(const r of w.assistance||[]){
    if(r.state!=='provided')continue;
    const a=plan.assets.find(x=>x.id===r.asset);
    if(original(plan,a)&&['产品外观','使用说明','实拍'].includes(a.role))
      entries.push({type:'provided',condition:r.question,source:a.name,role:a.role,
        reason:'用户已补充资料，需重新核对当前条件',limit:'非实测结论'});
  }
  for(const h of w.editorialHistory||[])for(const r of h.results||[]){
    if(!r.passed)entries.push({type:'lesson',condition:h.scripts?.[r.index]?.reason,reason:r.reasons.join('、'),limit:r.fix});
  }
  for(const r of w.sceneReviews||[])if(r.verdict==='fail')
    entries.push({type:'lesson',condition:r.stage,reason:r.cause||r.evidence,limit:r.fix});
  for(const report of w.comparisons||[])for(const r of report.rows||[])if(r.status==='fail')
    entries.push({type:'lesson',condition:r.id,reason:r.reason,limit:r.fix});
  if(!product||!entries.length){
    db.prepare('DELETE FROM product_notes WHERE project=?').run(id);
    return;
  }
  db.prepare('INSERT OR REPLACE INTO product_notes VALUES(?,?,?,?)')
    .run(id,product,Date.now(),JSON.stringify(entries.slice(-60).map(x=>({...x,country:w.market?.country}))));
}
export function productNotes(db,dir,id,plan){
  const product=identity(dir,plan);
  if(!product)return [];
  const rows=db.prepare('SELECT project,at,body FROM product_notes WHERE product=? AND project<>? ORDER BY at DESC LIMIT 5')
    .all(product,id).map(({project,at,body})=>({project,at,observations:JSON.parse(body)}));
  return screenNotes(rows,plan.workspace.market?.country);
}

export function assist(plan,input){
  const w=plan.workspace;
  const fail=message=>{throw Object.assign(Error(message),{status:400})};
  if(!Array.isArray(input)||input.length>8)fail('请合并同类缺口，最多八项');
  const records=w.assistance??=[];
  for(const x of input){
    if(x?.id){
      const r=records.find(a=>a.id===x.id);
      if(!r||!['defer','provided','alternative','open'].includes(x.state))fail('请核对协助项');
      if(x.state==='provided'){
        const a=plan.assets.find(a=>a.id===x.asset);
        if(!original(plan,a)||!['实拍','使用说明','产品外观'].includes(a.role))fail('需要本品原始资料，补充后仍需审核');
        r.asset=a.id;
      }
      r.state=x.state;
      continue;
    }
    if(!['identity','operation','effect','material'].includes(x?.kind)||
       ![x.question,x.reason,x.minimum,x.alternative].every(s=>typeof s==='string'&&s.trim().length>=3&&s.length<=300))
      fail('请说明关键缺口、影响、最少需要的资料和替代方式');
    if(x.candidateId&&!w.candidateIds?.includes(x.candidateId))fail('请核对受影响的方向');
    const id=hash(JSON.stringify([x.kind,x.question.trim(),x.candidateId,w.selectionRound])).slice(0,20);
    if(!records.some(r=>r.id===id))records.push({id,round:w.selectionRound,state:'open',kind:x.kind,question:x.question,
      reason:x.reason,minimum:x.minimum,alternative:x.alternative,candidateId:x.candidateId});
  }
}
export function planning(plan,notes=[]){
  const w=plan.workspace;
  const needs=(w.assistance||[]).filter(a=>a.state==='open'&&(!a.candidateId||a.round===w.selectionRound));
  const failures=(w.sceneReviews||[]).filter(r=>r.verdict==='fail');
  const repairs=failures.filter(r=>w.sceneReviews.findLast(x=>x.uid===r.uid&&x.stage===r.stage)===r)
    .map(r=>({uid:r.uid,stage:r.stage,cause:r.cause,fix:r.fix,route:r.route,retain:r.retain}));
  const campaign=w.campaign&&structuredClone(w.campaign);
  if(campaign&&(w.extraProof?.length||w.editorial?.results?.[0]?.validation)&&w.editorial?.phase==='draft'){
    const selected=w.ideas?.[w.selected]?.candidateId;
    if(!w.ideas?.[w.selected]?.assessment?.path||w.editorial.state==='pass')campaign.requests=campaign.requests.map(x=>({...x,ids:x.ids.filter(id=>id!==selected)})).filter(x=>x.ids.length);
    campaign.supplement={id:selected,state:w.editorial.state};
    if(w.editorial.state==='pass'&&w.ideas?.[w.selected]?.assessment?.real)campaign.available=Math.min(campaign.proof,campaign.available+1);
  }
  return {pending:w.pendingScripts,needs,repairs,notes,campaign,creative:creativePlan(w),
    instructions:'按编号绑定经验。历史记录仅作复核线索，不作功效依据。先解决可自主判断项，仅针对关键事实汇总 assistance，其他方向继续。'};
}

// Repeated identical corrective advice is not fresh evidence. Keep its causes,
// but withdraw that advice until the method is tested again.
export function screenNotes(rows,country){
  const counts=new Map();
  const key=x=>JSON.stringify([x.country,x.condition,x.reason,x.limit]);
  for(const r of rows)for(const x of r.observations){
    if(x.type==='lesson'&&x.limit)counts.set(key(x),(counts.get(key(x))||0)+1);
  }
  return rows.map(r=>({...r,observations:r.observations.map(x=>{
    const repeats=counts.get(key(x))||0;
    if(repeats>=3)return {...x,repeats,retired:true,limit:'同一问题和建议重复出现，停止沿用，改换方法后重新验证'};
    if(x.country&&x.country!==country)return {...x,scope:'市场未匹配',limit:'须核对本次市场，不能直接套用'};
    return x;
  })}));
}
