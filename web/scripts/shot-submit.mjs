// This entry point submits one already-authorized reservation. It never accepts raw media paths.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { availableVideos, shotModel } from './video-model.mjs';
import { archivedProject, taskVideoPreference } from './project-status.mjs';
import { mediaFile } from './story-media.mjs';
import { check, digest, readWorkspace } from './workspace-model.mjs';
import { productionView } from './shot-production.mjs';
import { inputPolicy } from './shot-inputs.mjs';
import { workspaceService } from './workspace-service.mjs';

const fingerprint = data=>createHash('sha256').update(data).digest('hex');
export function prepareInputs(dir,plan,run,temp) {
  const view=productionView(plan);
  const job=view?.live;
  check(job?.run===run && job.state==='reserved' && (job.trial||job.single?view.paused:!view.paused) && !job.dispatched,'没有可提交的预留，请先核对原回执');
  const row=view.rows.find(r=>r.uid===job.uid);
  check(row?.key===job.key && !plan.shots[row.index].locked,'镜头已更改或锁定');
  const inputs=inputPolicy(plan,row,job.trial?job.inputs.style:row.study||job.inputs?.style,job.inputs?.ids);
  check(digest(inputs)===digest(job.inputs),'用途或参考资料已更改');
  const denied=new Set(plan.assets.filter(a=>a.kind==='image' &&
    (a.instructionsOnly || ['使用说明','风格参考'].includes(a.role)))
    .map(a=>fingerprint(readFileSync(mediaFile(dir,a.id).path))));
  const args=[job.phase,'create','--prompt',job.planned,'--ratio',inputs.ratio,'--no-wait','--json'];
  const hashes=[];
  for (const id of inputs.ids) {
    const file=mediaFile(dir,id);
    check(file.type.startsWith('image/'),'只允许图片作为视觉输入');
    const bytes=readFileSync(file.path);
    const hash=fingerprint(bytes);
    check(!denied.has(hash),'该图片与说明图或风格参考内容相同，已阻止提交');
    const path=join(temp,'input-'+hashes.length+extname(id));
    writeFileSync(path,bytes,{flag:'wx',mode:0o600});
    hashes.push(hash);
    args.push(job.phase==='video'?'--first-frame':'--ref',path);
  }
  if (job.phase==='video') {
    if(inputs.duration) args.push('--duration',String(inputs.duration));
    args.push('--no-download');
    if(job.single) args.push('--no-audio');
  }
  return {job,args,hashes};
}

async function main([id,run,...rest]) {
  check(id && run && !rest.length,'只接受项目编号与预留编号');
  const dir=archivedProject(id);
  check(dir,'找不到当前项目');
  const {origin,state}=await workspaceService();
  check(state==='ready','快剪工作台未启动');
  const url=origin+'/api/workspace?id='+encodeURIComponent(id);
  const stateResponse=await fetch(url,{redirect:'error'});
  const snapshot=await stateResponse.json();
  check(stateResponse.ok && snapshot.production?.live?.run===run,'请重新核对当前预留');
  const temp=mkdtempSync(join(tmpdir(),'qc-inputs-'));
  try {
    const {job,args,hashes}=prepareInputs(dir,readWorkspace(dir).plan,run,temp);
    let video;
    if(job.phase==='video'){
      const row=snapshot.production.rows.find(r=>r.uid===job.uid);
      video=shotModel(await availableVideos(),taskVideoPreference(dir),row.requiredSeconds);
      args.push('--model',video.model,'--resolution',video.resolution);
      const i=args.indexOf('--duration',5);
      if(i<0) args.push('--duration',String(video.duration));
      else args[i+1]=String(video.duration);
    }
    const post=async (token,op,body)=>{
      const res=await fetch(url+'&action=change&token='+token,{method:'POST',redirect:'error',
        headers:{Origin:origin,'Content-Type':'application/json'},
        body:JSON.stringify({action:'production',op,uid:job.uid,run,...body})});
      const data=await res.json();
      check(res.ok,data.error||'工作台写入失败，请勿重复提交');
      return data;
    };
    const folder=join(dir,'02-剪辑工程','生成回执');
    mkdirSync(folder,{recursive:true});
    const receipt=join(folder,run+'.json');
    const dispatch=await post(snapshot.token,'dispatch',video?{model:video.model}:{});
    const record={run,video,uid:job.uid,phase:job.phase,inputs:job.inputs,hashes,prompt:job.planned};
    writeFileSync(receipt,JSON.stringify(record),{mode:0o600,flag:'wx'});
    let raw;
    try {
      raw=execFileSync('linktimes',args,{encoding:'utf8',stdio:['ignore','pipe','inherit']});
    } catch(error) {
      if (error.stdout) writeFileSync(join(folder,run+'.response.json'),error.stdout,{mode:0o600,flag:'wx'});
      process.exitCode=error.status||1;
      throw Error('提交状态需核对，请保留预留并检查原回执，禁止重提');
    }
    writeFileSync(join(folder,run+'.response.json'),raw,{mode:0o600,flag:'wx'});
    const response=JSON.parse(raw).data;
    const taskId=response?.scheduleId||response?.taskId;
    check(taskId,'未取得有效任务回执，请核对后再继续');
    await post(dispatch.token,'submitted',{taskId:String(taskId),prompt:job.planned,refs:job.inputs.ids});
    console.log(JSON.stringify({run,taskId,phase:job.phase,refs:job.inputs.ids}));
  } finally {
    rmSync(temp,{force:true,recursive:true});
  }
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error=>{
    console.error(error.message);
    process.exitCode ||= 1;
  });
}
