import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { projectRoot } from './workspace-service.mjs';

export const home = resolve(process.env.QUICKCUT_USER_HOME || homedir());
export const registry = join(home, '.linktimes', 'quickcut');
const manifest = join(registry, 'installation.json');
const marker = '<!-- linktimes-quickcut:managed-entry-v1 -->';
export const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
export function installed() {
  return existsSync(manifest) ? read(manifest) : null;
}
export function atomic(file, text) {
  const tmp = file + '.' + randomUUID();
  writeFileSync(tmp, text, { mode: 0o600, flag: 'wx' });
  renameSync(tmp, file);
}

// Only the discovery locations vary by host. Execution always uses the same project.
function skills() {
  const paths = new Set([join(home, '.agents', 'skills')]);
  for (const name of ['.cursor', '.claude', '.gemini', '.config/opencode', '.codex']) {
    const folder = join(home, name);
    if (existsSync(folder)) paths.add(join(folder, 'skills'));
  }
  return paths;
}

export function register(root = projectRoot) {
  const current = installed();
  if (current && current.root !== root) throw Error('已注册其他快剪目录，未切换或覆盖');
  const pkg = read(join(root, 'web/package.json'));
  if (pkg.name !== 'linktimes-quickcut') throw Error('无效快剪目录');
  const skill = join(root, '.agents/skills/linktimes-quickcut/SKILL.md');
  if (!existsSync(skill)) throw Error('缺少项目技能');
  const entry = `---
name: linktimes-quickcut
description: 打开快剪、检查快剪新版、升级或回滚快剪，继续上次剪辑，恢复创作空间，用户在快剪对话说“继续”时领取当前待办。
---
${marker}

使用本机已安装的快剪。不要在当前聊天目录创建项目副本。只处理用户明确指定的素材。
先读取 ${join(root, 'AGENTS.md')} 和 ${skill}。以 ${root} 为工作目录，使用本机 Node.js。
仅打开时执行 node web/scripts/workspace-open.mjs --json。继续上次剪辑时追加 --resume。
优先在当前应用的可见内置浏览器打开 url 并核对。没有内置浏览器时给出链接，未经选择不调用外部浏览器。
用户在快剪中说“继续”时先运行 node web/scripts/workspace-agent.mjs continue，按项目 docs/工作台与Agent联动.md 领取和回写。不要重复处理运行中的任务。
恢复结果只提供导航。核对项目、版本、审批、当前任务以及待办后再继续。修改“这里”必须读实时 context。
检查、升级或回滚快剪前先读 ${join(root, 'docs/共享安装与交接.md')}。只检查时不安装，不操作其他产品。
无本机命令权限时，按 ${join(root, 'docs/创作空间与本机Agent.md')} 使用已核实的本机服务。
`;
  const entries = [],
    conflicts = [];
  mkdirSync(registry, { recursive: true, mode: 0o700 });
  for (const base of skills()) {
    const dir = join(base, 'linktimes-quickcut');
    const file = join(dir, 'SKILL.md');
    try {
      mkdirSync(base, { recursive: true });
      if (!lstatSync(dir, { throwIfNoEntry: false })) mkdirSync(dir);
      else {
        if (!lstatSync(dir).isDirectory() || !lstatSync(file, { throwIfNoEntry: false })?.isFile())
          throw Error('已有同名目录');
        const previous = readFileSync(file, 'utf8');
        if (!previous.includes(marker)) throw Error('保留已有技能');
        if (previous === entry) {
          entries.push(file);
          continue;
        }
      }
      atomic(file, entry);
      entries.push(file);
    } catch (error) {
      conflicts.push({ file, reason: error.message });
    }
  }
  const info = { root, version: pkg.version, entries, conflicts };
  if (JSON.stringify(current) !== JSON.stringify(info)) atomic(manifest, JSON.stringify(info, null, 2));
  return info;
}
