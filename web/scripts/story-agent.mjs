import { usable } from './workspace-model.mjs';
import { randomUUID } from 'node:crypto';
import { readdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { archive, archivedProject } from './project-status.mjs';
import { cli, run } from './common.mjs';
import { formats, loadPlan, mediaFile, savePlan } from './story-media.mjs';

export function requestMatch(plan) {
  if (!plan.assets.some(usable)) throw Error('请先导入图片或视频');
  if (!plan.shots.some(s=>!s.locked)) throw Error('全部镜头已锁定');
  return {...plan,agent:{token:randomUUID(),state:'pending',requestedAt:new Date().toISOString()}};
}

export function applyMatch(plan,{token,choices}) {
  if (!token || plan.agent?.state!=='pending' || token!==plan.agent.token) throw Error('匹配请求已失效，请重新读取分镜');
  if (!Array.isArray(choices)) throw Error('缺少匹配结果');
  const shots=plan.shots.slice(), seen=new Set();
  for (const {shot,asset,offset=0,reason} of choices) {
    const s=shots[shot-1];
    if (!Number.isInteger(shot)||!s||s.locked||seen.has(shot)) throw Error('镜号无效、重复或已锁定');
    if (typeof reason!=='string'||!reason.trim()||reason.length>240) throw Error('请简述匹配理由');
    seen.add(shot);
    if (asset===null) continue;
    const a=plan.assets.find(item=>item.id===asset && ['image','video'].includes(item.kind));
    if (!usable(a) || !Number.isFinite(offset) || offset<0 ||
        (a.kind==='image'?offset!==0:offset+s.seconds>a.duration+.001)) throw Error('第 '+shot+' 镜素材或时间范围无效');
    shots[shot-1]={...s,asset,offset};
  }
  if (seen.size!==shots.filter(s=>!s.locked).length) throw Error('请逐一处理未锁定镜头，缺少合适画面时填 null');
  return {...plan,shots,agent:{state:'done',choices:choices.map(({shot,asset,reason})=>({shot,asset,reason}))}};
}

// Sample only the visuals explicitly imported into this storyboard. Each strip
// reads left to right. Separate seeks keep long sources from decoding in full.
export function prepareMatch(dir,plan) {
  if (plan.agent?.state!=='pending') throw Error('当前没有待匹配请求');
  const folder=mkdtempSync(join(tmpdir(),'quickcut-match-'));
  const assets=plan.assets.filter(usable).map((a,i)=>{
    const {path}=mediaFile(dir,a.id);
    const count=a.kind==='image'?1:Math.min(8,Math.max(3,Math.ceil(a.duration/5)));
    const times=Array.from({length:count},(_,j)=>Number((a.duration*(j+.5)/count).toFixed(3)));
    const strip=join(folder,(i+1)+'.jpg');
    const frameAt=t=>run('ffmpeg',['-v','error','-nostdin',...formats,...(a.kind==='video'?['-ss',String(t)]:[]),
      '-i',path,'-frames:v','1','-vf','scale=360:270:force_original_aspect_ratio=decrease,pad=360:270:(ow-iw)/2:(oh-ih)/2',
      '-f','image2pipe','-c:v','mjpeg','pipe:1'],{stdio:'pipe'});
    const frames=times.map((t,index)=>{
      const frame=frameAt(t);
      if (frame.length || !t) return frame;
      // A seek near the end of a low-frame-rate video may land past its last frame.
      times[index]=Math.max(0,t-1);
      return frameAt(times[index]);
    });
    if (frames.some(f=>!f.length)) throw Error('无法读取素材 '+a.name+' 的关键帧');
    run('ffmpeg',['-v','error','-f','mjpeg','-i','pipe:0','-vf','tile='+count+'x1','-frames:v','1',strip],
      {input:Buffer.concat(frames),stdio:'pipe'});
    return {...a,times,strip};
  });
  return {token:plan.agent.token,landscape:plan.landscape,shots:plan.shots.map((s,i)=>({...s,shot:i+1})),assets};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) cli(()=>{
  const [, ,action='list',id]=process.argv;
  if (action==='list') {
    const pending=[];
    for (const entry of readdirSync(archive,{withFileTypes:true})) {
      if (!entry.isDirectory() || !/^\d{8}_/.test(entry.name)) continue;
      try {
        const {agent}=loadPlan(join(archive,entry.name));
        if (agent?.state==='pending') pending.push({id:entry.name,requestedAt:agent.requestedAt});
      } catch(e) { if (e.code!=='ENOENT') console.warn('无法读取分镜',entry.name); }
    }
    return console.log(JSON.stringify(pending));
  }
  const dir=archivedProject(id);
  if (!dir) throw Error('找不到项目');
  const plan=loadPlan(dir);
  if (action==='prepare') return console.log(JSON.stringify(prepareMatch(dir,plan)));
  if (action!=='apply') throw Error('仅支持 list、prepare、apply');
  const updated=applyMatch(plan,JSON.parse(readFileSync(0,'utf8')));
  updated.revision++;
  savePlan(dir,updated,plan.revision);
  console.log(JSON.stringify(updated.agent));
});
