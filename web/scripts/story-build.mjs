import {needsAlignment} from './production-flow.mjs';
import {inLibrary} from './production-recipe.mjs';
import {compileEdit} from './edit-direction.mjs';
import {selectedScript} from './product-script.mjs';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { usable } from './workspace-model.mjs';
import { build } from './build.mjs';
import { run } from './common.mjs';
import { assertDir, formats, loadPlan, mediaFile } from './story-media.mjs';
import { inspectTimeline } from './edit-review.mjs';

function signature(dir) {
  const hash = createHash('sha256');
  function visit(folder) {
    for (const name of readdirSync(assertDir(folder)).sort()) {
      if (name === '.DS_Store' || name === '.openfilm') continue;
      const path = join(folder,name), st = lstatSync(path);
      hash.update(name);
      if (st.isDirectory()) visit(path);
      else if (!st.isFile()) throw Error('工程含外部链接，已停止更新');
      else if (/\.(mp4|wav)$/.test(name)) hash.update(st.size+':'+st.mtimeMs);
      else hash.update(readFileSync(path));
    }
  }
  visit(dir);
  return hash.digest('hex');
}
export function generate(dir, edits=[]) {
  const plan = loadPlan(dir);
  if(needsAlignment(plan))throw Error('请按当前配音逐句实测对齐，再装配工程');
  const edit = assertDir(join(dir,'02-剪辑工程'));
  const current = join(edit,'latest');
  const stamp = join(dir,'.story-build');
  const previous = existsSync(current);
  function check() {
    if (previous !== existsSync(current) || (previous && (!existsSync(stamp) ||
        !lstatSync(stamp).isFile() || signature(current)!==readFileSync(stamp,'utf8')))) {
      throw Error('当前工程已有手动修改，已保留原工程。请让 Agent 合并分镜改动。');
    }
  }
  check();
  const temp = mkdtempSync(join(dir,'.story-'));
  const dest = join(temp,'preview');
  const backup = join(temp,'previous');
  try {
    const [width,height] = plan.landscape ? [1920,1080] : [1080,1920];
    let end = 0;
    const script=selectedScript(plan.workspace||{});
    const cuts=compileEdit(plan,script);
    if(script?.audio==='voice'&&plan.shots.some(s=>s.editing?.line)&&!plan.assets.some(a=>a.id===plan.voice&&a.role==='配音'))
      throw Error('需要最终配音后再装配口播版');
    const segments = plan.shots.map((s,i)=>{
      const a = plan.assets.find(item=>item.id===s.asset);
      if(!inLibrary(a,s.offset,s.seconds))throw Error('复用区间超出原模板许可');
      if (!usable(a)) throw Error('请补全第 '+(i+1)+' 镜的可剪画面');
      if (a.kind==='video' && s.offset+s.seconds>a.duration+.001) throw Error('第 '+(i+1)+' 镜素材太短，请缩短时长或提前入点');
      const changes=edits.filter(e=>e.uid===s.uid);
      if(changes.length && s.locked)throw Error('不能修改锁定镜头');
      const caption=changes.find(e=>e.kind==='caption');
      const trim=changes.find(e=>e.kind==='trim');
      const cut=cuts[i];
      const focus=changes.find(e=>e.kind==='focus')||cut.focus;
      if(trim&&cut.line)throw Error('有实际台词时请先重排声音与剪点');
      const start = end;
      end = Math.round((end+s.seconds)*1000)/1000;
      return {uid:s.uid,subStart:cut.subStart,subEnd:cut.subEnd,gain:cut.gain,filters:cut.filters,fx:cut.fx,originalSound:!!s.originalSound&&!!a.hasAudio,start,end,text:caption?.text??s.text,focus,trim,file:join(temp,i+'.mp4'),sourceId:a.id,sourceOffset:s.offset+(trim?.offset||0)};
    });
    if (end>3600 || !segments.length) throw Error('请保留至少一个镜头，总长不超过一小时');
    const ff = args=>run('ffmpeg',['-nostdin','-v','error',...args],{stdio:'pipe'});
    const voiceover = join(temp,'voice.wav');
    const audio = plan.assets.find(a=>a.id===plan.voice && a.kind==='audio');
    if (audio && Math.abs(audio.duration-end)>.08) throw Error('请先点击「按配音时长分配」或调整镜头时长');
    ff([...(audio?[...formats,'-i',mediaFile(dir,audio.id).path,'-af','apad']:['-f','lavfi','-i','anullsrc=r=44100:cl=stereo']),'-t',String(end),'-ar','44100','-ac','2',voiceover]);
    for (const [i,s] of segments.entries()) {
      const a = plan.assets.find(item=>item.id===s.sourceId);
      const filters=['fps=30','scale='+width+':'+height+':force_original_aspect_ratio=increase','crop='+width+':'+height,'setsar=1'];
      if(s.trim)filters.unshift('trim=duration='+s.trim.seconds,'setpts=(PTS-STARTPTS)*'+((s.end-s.start)/s.trim.seconds));
      if(s.focus){
        const {size,left,top}=s.focus;
        const even=v=>2*Math.floor(v/2);
        filters.push('crop='+[width*size,height*size,width*left,height*top].map(even).join(':'),'scale='+width+':'+height);
      }
      filters.push(...s.filters);
      filters.push('tpad=stop_mode=clone:stop_duration=0.1');
      ff([...formats,...(a.kind==='image'?['-loop','1']:['-ss',String(s.sourceOffset)]),
        '-i',mediaFile(dir,a.id).path,...(s.originalSound?['-c:a','aac']:['-an']),'-t',String(s.end-s.start),
        '-vf',filters.join(','),
        '-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p',s.file]);
    }
    const config = join(temp,'build.json');
    const callouts=cuts.filter(c=>c.callout).map(c=>({...c.callout,start:c.start,end:c.end}));
    const mix=plan.mix;
    const music=mix?mediaFile(dir,mix.id).path:undefined;
    const effects=segments.filter(s=>s.fx).map(s=>({file:mediaFile(dir,s.fx.id).path,
      at:s.start+s.fx.at,seconds:s.fx.seconds,gain:s.fx.gain??.25}));
    writeFileSync(config, JSON.stringify({width,height,voiceover,segments,clean:true,allowSilentShots:true,
      callouts,music,musicOffset:mix?.offset,musicGain:mix?.gain,effects}));
    build(config,dest);
    const manifest = join(dest,'manifest.json');
    const data = JSON.parse(readFileSync(manifest,'utf8'));
    data.config='../../edit-plan.json';
    data.originalConfig.voiceover='assets/voiceover.wav';
    if(music)data.originalConfig.music='assets/music'+extname(music);
    data.originalConfig.effects.forEach((fx,i)=>{fx.file='assets/effect-'+i+extname(fx.file)});
    data.segments.forEach((s,i)=>{
      s.source=mediaFile(dir,s.sourceId).path;
      data.originalConfig.segments[i].file=s.asset;
    });
    writeFileSync(manifest,JSON.stringify(data,null,2));
    if (inspectTimeline(dest).pictures!==segments.length) throw Error('工程镜头核验失败');
    writeFileSync(join(temp,'stamp'),signature(dest));
    check();
    if(loadPlan(dir).revision!==plan.revision)throw Error('分镜已更新，请重试');
    if (previous) renameSync(current,backup);
    try { renameSync(dest,current); }
    catch (error) { if (previous) renameSync(backup,current); throw error; }
    renameSync(join(temp,'stamp'),stamp);
    if(previous && edits.length) renameSync(backup,join(dir,'.before-comparison-'+plan.revision+'-'+Date.now()));
    else if (previous) rmSync(backup,{recursive:true});
  } finally {
    if (!existsSync(backup)) rmSync(temp,{recursive:true,force:true});
  }
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const dir=process.argv[2];
    generate(dir);
    if(loadPlan(dir).shots.some(s=>s.beat)){
      import("./workspace-api.mjs").then(({queueComparison})=>queueComparison(basename(dir))).catch(e=>{console.error(e.message);process.exitCode=1});
    }
  }
  catch (e) { console.error(e.message); process.exitCode=1; }
}
