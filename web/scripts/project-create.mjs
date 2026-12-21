import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { archive, markProject } from './project-status.mjs';

export class ProjectInputError extends Error {}

function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ProjectInputError('请填写剪辑项目信息');
  const { title, brief = '', kind = 'recording' } = input;
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 80 || /[\x00-\x1f\x7f]/.test(title)) {
    throw new ProjectInputError('项目名称需为 1–80 个字符，不能包含换行');
  }
  if (typeof brief !== 'string' || brief.length > 8000 || brief.includes('\0')) throw new ProjectInputError('剪辑要求最多填写 8000 个字符');
  if (!['recording', 'montage'].includes(kind)) throw new ProjectInputError('请选择录屏口播或素材混剪');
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
    const project = { schemaVersion: 1, ...config, createdAt: now.toISOString() };
    writeFileSync(join(directory, 'quickcut.json'), `${JSON.stringify(project, null, 2)}\n`, { flag: 'wx' });
    const kindLabel = config.kind === 'recording' ? '录屏口播' : '素材混剪';
    writeFileSync(join(directory, '剪辑需求.md'), `# ${config.title}\n\n类型：${kindLabel}\n\n${config.brief || '收到素材后，结合用户要求整理剪辑方案。'}\n\n将本项目的素材交给 Codex，先生成可预览工程。当前版本确认后，再导出成片。\n`, { flag: 'wx' });
    register(directory, 'paused', '等待素材：将视频和剪辑要求交给 Codex');
    return { project: { id: basename(directory), ...project }, directory };
  } catch (error) {
    // Only roll back the empty archive created by this invocation.
    rmSync(directory, { recursive: true, force: true });
    throw error;
  }
}
