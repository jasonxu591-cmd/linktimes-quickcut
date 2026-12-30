import { splitScript } from '../dashboard/story-model.js';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { archive, markProject } from './project-status.mjs';

export class ProjectInputError extends Error {}

function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ProjectInputError('请填写剪辑项目信息');
  const { title, brief = '', kind = 'auto' } = input;
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 80 || /[\x00-\x1f\x7f]/.test(title)) {
    throw new ProjectInputError('项目名称需为 1–80 个字符，不能包含换行');
  }
  if (typeof brief !== 'string' || brief.length > 8000 || brief.includes('\0')) throw new ProjectInputError('剪辑要求最多填写 8000 个字符');
  if (!['auto', 'recording', 'montage', 'script', 'creative'].includes(kind)) throw new ProjectInputError('请选择有效的剪辑类型');
  if (kind === 'script' && !brief.trim()) throw new ProjectInputError('请填写成片文案');
  return { title: title.trim(), brief: brief.trim(), kind };
}

function datePrefix(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type).value).join('');
}

export function createProject(input, { archiveRoot = archive, now = new Date(), register = markProject } = {}) {
  const config = validate(input);
  const safeName = config.title.replace(/[<>:"/\\|?*]/g, '-').replace(/[. ]+$/g, '').replace(/^\.+/g, '').slice(0, 64) || '新剪辑';
  const stem = `${datePrefix(now)}_${safeName}`;
  mkdirSync(archiveRoot, { recursive: true });
  let directory;
  for (let suffix = 1; suffix <= 1000; suffix++) {
    directory = join(archiveRoot, suffix === 1 ? stem : `${stem}_${suffix}`);
    try {
      mkdirSync(directory);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (suffix === 1000) throw new ProjectInputError('同名项目过多，请换一个项目名称');
    }
  }
  try {
    for (const section of ['01-原素材', '02-剪辑工程', '03-交付']) mkdirSync(join(directory, section));
    const project = { schemaVersion: 1, directorVersion:2, creativePipeline:1, semanticReview:true, ...config, createdAt: now.toISOString() };
    writeFileSync(join(directory, 'quickcut.json'), `${JSON.stringify(project, null, 2)}\n`, { flag: 'wx' });
    if (config.kind === 'script') {
      const plan = {version:1, revision:0, landscape:false, voice:'', shots:splitScript(config.brief), assets:[]};
      writeFileSync(join(directory,'edit-plan.json'),JSON.stringify(plan,null,2),{flag:'wx'});
    }
    const kindLabel = { auto: '自动判断', recording: '录屏口播', montage: '素材混剪', script: '文案成片', creative:'AI 创作' }[config.kind];
    writeFileSync(join(directory, '剪辑需求.md'), `# ${config.title}\n\n类型：${kindLabel}\n\n${config.brief || '收到素材后，结合用户要求整理剪辑方案。'}\n\n先区分参考资料和可剪素材。产品创作先确认创意，再确认分镜和需要生成的画面，随后制作预览。已有素材剪辑按用户要求执行。当前版本确认后再导出。\n`, { flag: 'wx' });
    register(directory, 'paused', config.kind === 'script' ? '分镜已拆分，待匹配素材' : '等待素材与需求，先区分参考资料和可剪素材');
    return { project: { id: basename(directory), ...project }, directory };
  } catch (error) {
    // Only roll back the empty archive created by this invocation.
    rmSync(directory, { recursive: true, force: true });
    throw error;
  }
}
