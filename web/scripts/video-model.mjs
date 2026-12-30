import { createHash } from 'node:crypto';
import { readVideoCatalog } from './cli-status.mjs';

export function videoOptions(videos) {
  return videos.filter(item => item.model && item.resolutions?.includes('720P')).map(item => {
    const [min, max] = item.durationRangeByResolution?.['720P'] ?? item.durationRange ?? [];
    const id = createHash('sha256').update(item.model).digest('hex');
    return {
      spec: { model: item.model, priceTier: 'default', resolution: '720P' },
      info: { id, name: item.displayName || item.model, min, max, inputs: item.inputTypes, ratios: item.ratios },
    };
  });
}

let cache;
let pending;
export async function availableVideos() {
  if (cache?.expires > Date.now()) return cache.options;
  pending ??= readVideoCatalog().then(videos => {
    if (!Array.isArray(videos)) throw new Error('无法读取视频模型');
    const options = videoOptions(videos);
    if (options.length) cache = { options, expires: Date.now() + 300_000 };
    return options;
  }).finally(() => { pending = undefined; });
  return pending;
}

export const defaultVideoModel='minimax-h3-route-e';
export function shotModel(options, preference, seconds) {
  const model=preference?.model || defaultVideoModel;
  const option=options.find(o=>o.spec.model===model);
  if(!option) throw Error('所选视频模型不支持 720P 或暂不可用，请核对模型');
  const {min,max}=option.info;
  const duration=Math.max(min??1,Math.ceil(seconds));
  if(!Number.isFinite(duration)||duration>max) throw Error('连续镜头超出所选模型时长，请调整分镜');
  return {model,resolution:option.spec.resolution,duration};
}
