import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const checks = [];
const [major, minor] = process.versions.node.split('.').map(Number);
checks.push({ name: 'Node.js', ok: major > 22 || (major === 22 && minor >= 13), version: process.versions.node, required: true });
for (const name of ['ffmpeg', 'ffprobe', 'linktimes']) {
  const result = spawnSync(name, [name === 'linktimes' ? '--version' : '-version'], { encoding: 'utf8', timeout: 5000, windowsHide: true });
  checks.push({ name, ok: result.status === 0, required: name !== 'linktimes' });
}
try {
  const pkg = JSON.parse(readFileSync(new URL('../node_modules/openfilm/package.json', import.meta.url), 'utf8'));
  checks.push({ name: 'OpenFilm', ok: pkg.version === JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).dependencies.openfilm, version: pkg.version, required: true });
} catch {
  checks.push({ name: 'OpenFilm', ok: false, required: true });
}
const ready = checks.every(check => check.ok || !check.required);
console.log(JSON.stringify({ ready, checks, note: 'Linktimes CLI 用于云生成，本地剪辑可独立使用。' }, null, 2));
if (!ready) process.exitCode = 1;
