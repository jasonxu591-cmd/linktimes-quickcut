import { spawnSync } from 'node:child_process';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { outerProject, projectAround, PROJECT_DIR } from 'openfilm/kernel/project-folder';
import { mkdirSync, writeFileSync } from 'node:fs';

export const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const root = dirname(webRoot);
const mediaTools = ['ffmpeg', 'ffprobe'];

export function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.error?.code === 'ENOENT' && mediaTools.includes(command)) {
    throw new Error(`本机尚未准备好 ${command}。请让 Codex 安装或检查 FFmpeg（包含 ffprobe），完成后重新打开本项目。`);
  }
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} 执行失败 (${result.status})`);
  return result.stdout;
}
export function requireMediaTools() {
  for (const command of mediaTools) run(command, ['-version'], { stdio: 'ignore' });
}
export function probe(path) {
  return JSON.parse(run('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', path], { encoding: 'utf8', stdio: 'pipe' }));
}
export function prepareOpenfilmProject(cwd) {
  requireMediaTools();
  const project = projectAround(cwd);
  if (project) {
    // OpenFilm uses this marker to skip its first-run Studio navigation.
    const state = join(outerProject(project), PROJECT_DIR);
    mkdirSync(state, { recursive: true });
    writeFileSync(join(state, 'opened'), '', { flag: 'a' });
  }
}
export function openfilm(args, cwd) {
  const filmCommand = ['look', 'render'].includes(args[0]);
  if (filmCommand && !args.some(arg => ['-h', '--help'].includes(arg))) {
    prepareOpenfilmProject(cwd);
  }
  const command = filmCommand ? ['film', ...args] : args;
  run(process.execPath, [join(webRoot, 'node_modules/openfilm/bin/openfilm.mjs'), ...command], {
    cwd,
    env: { ...process.env, OPENFILM_NO_BROWSER: '1' },
  });
}
export function cli(main) {
  Promise.resolve().then(main).catch(error => { console.error(`\n错误：${error.message}`); process.exitCode = 1; });
}
