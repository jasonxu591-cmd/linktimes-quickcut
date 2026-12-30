import { requireReviewed } from './scene-review.mjs';
import { storyUploaded,queueComparison } from './workspace-api.mjs';
import { randomUUID } from 'node:crypto';
import { usable,confirmed,readJSON } from './workspace-model.mjs';
import { requestMatch } from './story-agent.mjs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { archivedProject, markProject, projectIsBusy, webRoot } from './project-status.mjs';
import { importAsset, loadPlan, mediaFile, savePlan } from './story-media.mjs';
import { streamVideoFile } from './delivery-preview.mjs';

export function updatePlan(plan, input) {
  const valid = (v,n)=>typeof v==='string' && v.length<=n && !/[\r\n\0]/.test(v);
  const visuals = new Set(plan.assets.filter(usable).map(a=>a.id));
  if (!Array.isArray(input.shots) || !input.shots.length || input.shots.length>8000 ||
      (input.voice && !plan.assets.some(a=>a.id===input.voice && a.kind==='audio'))) throw Error('请检查配音和分镜数量');
  const seen=new Set();
  const shots = input.shots.map(({uid,text,seconds,cue,offset,asset,locked},i)=>{
    if (!valid(text,500) || !valid(cue,150) || !Number.isFinite(seconds) || seconds<.1 || seconds>600 ||
        !Number.isFinite(offset) || offset<0 || (asset!=='' && !visuals.has(asset))) throw Error('请检查第 '+(i+1)+' 镜内容，时长应为 0.1 至 600 秒');
    const prev=uid&&plan.shots.find(s=>s.uid===uid);
    if (uid&&(!prev||seen.has(uid))) throw Error('镜头标识已失效');
    seen.add(uid);
    return {...prev,uid:uid||randomUUID(),text,seconds,cue,offset,asset,locked:!!locked};
  });
  const assets = plan.assets.map(a=>{
    const tags = input.tags?.[a.id] ?? a.tags ?? '';
    if (!valid(tags,300)) throw Error('素材标签最多 300 字');
    return {...a,tags};
  });
  return {...plan,assets,shots,voice:input.voice||'',landscape:!!input.landscape};
}

export async function storyApi(req,res,url,{send,origin,readJson,opening,exporting,trashing,syncProjects}) {
  const id = url.searchParams.get('id'), dir = archivedProject(id);
  if (!dir) return send(res,404,{error:'找不到项目'});
  const action = url.searchParams.get('action');
  const read = ['GET','HEAD'].includes(req.method);
  if (!read && (req.method!=='POST'||req.headers.origin!==origin)) return send(res,403,{error:'请从本机工作台操作'});
  if (!read && (opening.has(id)||exporting.has(id)||trashing.has(id)||projectIsBusy(id))) return send(res,409,{error:'项目正在处理，请稍后再试'});
  if (!read) opening.add(id);
  try {
    let plan = loadPlan(dir);
    if (read) {
      if (action==='revision') return send(res,200,{revision:plan.revision});
      if (action==='media') {
        const file = url.searchParams.get('file');
        if (plan.assets.some(a=>a.id===file) && await streamVideoFile(req,res,mediaFile(dir,file))) return;
        return send(res,404,{error:'素材不存在'});
      }
      return send(res,200,plan);
    }
    if (String(plan.revision)!==url.searchParams.get('revision')) return send(res,409,{error:'分镜已在其他页面更新，请刷新后再编辑'});
    if (plan.design && action==='save') throw Error('请从创作空间编辑设计稿');
    if (action==='agent') plan=requestMatch(plan);
    else if (action==='cancel') delete plan.agent;
    else if (action==='upload') plan.assets.push(await importAsset(dir,url.searchParams.get('name')||'',req));
    else if (action==='save') plan=updatePlan(plan,await readJson(req,4*1024*1024));
    else if (action==='build') {
      if (plan.agent?.state==='pending') throw Error('请等待 Agent 匹配完成或取消匹配');
      if ((plan.workspace?.route||readJSON(dir,'quickcut.json',{}).kind)==='creative' || plan.workspace?.deferred || plan.design || plan.workspace?.ideas?.length){
        if(!plan.workspace||!confirmed(plan,'frames'))throw Error('请先在创作空间确认当前分镜与画面');
      }
      requireReviewed(plan,'image');
      markProject(dir,'editing','正在生成分镜工程');
      try {
        await promisify(execFile)(process.execPath,[join(webRoot,'scripts/story-build.mjs'),dir]);
        markProject(dir,'ready','工程已就绪');
        queueComparison(id);
      } catch (e) {
        markProject(dir,'paused','分镜工程生成中止，请检查分镜或已有修改');
        throw Error(e.stderr?.trim() || '工程生成失败');
      } finally { syncProjects(true); }
      return send(res,200,{ready:true});
    } else return send(res,400,{error:'操作无效'});
    if (action==='save'||action==='upload') delete plan.agent;
    plan.revision++;
    savePlan(dir,plan,plan.revision-1);
    if(action==='upload')storyUploaded(id,url.searchParams.get('version')||'');
    if(action==='save')markProject(dir,'paused','分镜已修改，待生成工程');
    send(res,200,plan);
  } catch(e) {
    if (res.headersSent) return res.destroy();
    send(res,400,{error:e.code?'无法访问分镜或素材文件':e.message});
  } finally { if (!read) opening.delete(id); }
}
