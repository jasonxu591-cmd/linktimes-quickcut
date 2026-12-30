import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream, mkdirSync, rmdirSync, lstatSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { join, extname } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { webRoot } from './common.mjs';
const run = promisify(execFile);
const types = {'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp',
  '.mp4':'video/mp4','.mov':'video/quicktime','.webm':'video/webm','.m4v':'video/mp4',
  '.mp3':'audio/mpeg','.m4a':'audio/mp4','.wav':'audio/wav'};
export const formats = ['-protocol_whitelist','file,pipe','-format_whitelist','mov,matroska,webm,image2,jpeg_pipe,png_pipe,webp_pipe,mp3,wav'];
export function assertDir(dir) {
  if (!lstatSync(dir).isDirectory()) throw Error('项目目录无效');
  return dir;
}
export function loadPlan(dir) {
  const file = join(dir,'edit-plan.json');
  if (!lstatSync(file).isFile()) throw Error('分镜文件无效');
  return JSON.parse(readFileSync(file,'utf8'));
}
export function savePlan(dir, plan, expectedRevision) {
  const tmp = join(dir,'.plan-'+randomUUID());
  const lock=join(dir,'.story-write-lock');
  mkdirSync(lock);
  try {
    if (expectedRevision===-1 ? lstatSync(join(dir,'edit-plan.json'),{throwIfNoEntry:false}) : expectedRevision!==undefined && loadPlan(dir).revision!==expectedRevision) throw Error('分镜已更新，请刷新后再操作');
    writeFileSync(tmp,JSON.stringify(plan,null,2),{flag:'wx'});
    renameSync(tmp,join(dir,'edit-plan.json'));
  } finally { rmdirSync(lock); }
}
export function mediaFile(dir,id) {
  if (!/^[a-f0-9-]{36}\.[a-z0-9]+$/.test(id) || !types[extname(id)]) throw Error('素材编号无效');
  const path = join(assertDir(join(dir,'01-原素材')),id);
  if (!lstatSync(path).isFile()) throw Error('素材已移动');
  return {path,type:types[extname(id)]};
}
export async function importAsset(dir,name,req) {
  const ext = extname(name).toLowerCase(), type = types[ext];
  if (!type || name.length > 255) throw Error('请选择 MP4、MOV、WebM、图片或音频');
  const id = randomUUID()+ext;
  const file = join(assertDir(join(dir,'01-原素材')),id);
  const frame = file+'.jpg';
  try {
    await pipeline(req,createWriteStream(file,{flags:'wx'}));
    const {stdout} = await run('ffprobe',['-v','error',...formats,'-show_streams','-show_format','-of','json',file],{timeout:15000});
    const {streams,format} = JSON.parse(stdout);
    const kind = type.split('/')[0];
    const stream = streams.find(s=>s.codec_type===(kind==='audio'?'audio':'video') && !s.disposition?.attached_pic);
    if (kind==='image' && !['png','mjpeg','webp'].includes(stream?.codec_name)) throw Error();
    const duration = kind==='image' ? 0 : Number(stream?.duration || format.duration);
    if (!stream || (kind!=='image' && !(duration>0 && Number.isFinite(duration)))) throw Error();
    let labels = '';
    if (kind!=='audio' && process.platform==='darwin') {
      try {
        await run('ffmpeg',['-v','error',...formats,'-ss',String(duration/2),'-i',file,'-frames:v','1','-vf','scale=480:-2',frame],{timeout:15000});
        labels = (await run('swift',[join(webRoot,'scripts/story-labels.swift'),frame],{timeout:30000})).stdout.trim().replaceAll('\n',', ');
      } catch { /* Vision is optional. File names and manual tags still work. */ }
    }
    const rotated = Math.abs(stream.side_data_list?.find(s=>s.rotation)?.rotation)===90;
    return {id,name,kind,contentHash:kind==='image'?createHash('sha256').update(readFileSync(file)).digest('hex'):undefined,hasAudio:streams.some(s=>s.codec_type==='audio'),duration,labels,tags:'',width:rotated?stream.height:stream.width,height:rotated?stream.width:stream.height};
  } catch {
    rmSync(file,{force:true});
    throw Error('无法读取 '+name+'，请检查格式、文件完整性和 FFmpeg');
  } finally { rmSync(frame,{force:true}); }
}
