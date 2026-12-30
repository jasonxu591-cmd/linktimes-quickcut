import { transferPlan } from './reference-design.mjs';
import { observeHandling } from './handling.mjs';
// Only project IDs cross the generation boundary. Never forward caller-supplied CLI flags.
function need(ok, message) {
  if (!ok) throw Object.assign(Error(message), {status:400});
}
export const styleVideos = assets => assets.filter(a=>a.kind==='video' && a.role==='风格参考');
export const productImages = assets => assets.filter(a=>a.kind==='image' && a.role==='产品外观' && !a.instructionsOnly);

export function styleStudy(assets, study) {
  const videos=styleVideos(assets);
  if (!videos.length && !study) return;
  const video=videos.find(a=>a.id===study?.video);
  need(video,'请先从本次风格参考视频提取场景和拍摄依据');
  const range=study.range;
  need(Array.isArray(range) && range.length===2 && range.every(Number.isFinite) &&
    range[0]>=0 && range[0]<range[1] && range[1]<=video.duration,'参考片段超出视频时长');
  const result={video:video.id,range:[...range],handling:observeHandling(study.handling)};
  for (const key of ['setting','camera','light','composition','adapt']) {
    const text=study[key];
    need(typeof text==='string' && text.trim() && text.length<=400,'请记录参考片的环境、机位、光线、构图和本镜采用的拍法');
    result[key]=text.trim();
  }
  result.transfer=transferPlan(result,study.transfer);
  return result;
}

export function visualDirection(study) {
  const t=study?.transfer;
  if (!t) return '';
  return [t.principle,t.technique,t.design].join('。');
}

export function inputPolicy(plan,row,study,ids) {
  const {assets,shots}=plan;
  const shot=shots[row.index];
  need(shot && shot.uid===row.uid,'镜头已变化');
  const style=styleStudy(assets,study);
  const video=row.phase==='video';
  const product=productImages(assets);
  const first=shot.frame || shot.keyframes?.[0]?.id;
  const allowed=video ? assets.filter(a=>a.id===first && a.kind==='image' &&
    !a.instructionsOnly && ['实拍','可剪素材'].includes(a.role)) : product;
  if (video) need(allowed.length===1,'视频只能以本镜已确认的可用关键帧为首帧');
  if (ids===undefined) {
    need(allowed.length<=1,'请按本镜实际产品选择外观图编号');
    ids=allowed.map(a=>a.id);
  }
  need(Array.isArray(ids) && new Set(ids).size===ids.length &&
    ids.every(id=>allowed.some(a=>a.id===id)) && (!allowed.length || ids.length),
    video?'只能使用本镜已确认首帧':'关键帧只能传入产品外观图，说明图和风格参考禁止上传');
  need(video || ids.length || !assets.some(a=>a.role==='使用说明'||a.instructionsOnly),
    '只有说明资料不能还原外观，请核对产品外观图');
  return {ids:[...ids],style,...(video && row.sequence?{duration:Math.ceil(row.requiredSeconds)}:{}),ratio:plan.landscape?'16:9':'9:16',kind:video?'首帧':'产品外观'};
}
