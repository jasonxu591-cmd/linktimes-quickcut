// Local JSON bridge for agents with access to this workspace.
import { readFileSync } from 'node:fs';
import { workspaceService } from './workspace-service.mjs';
const [action = 'context', id = '', token = '', version = ''] = process.argv.slice(2);
try {
  const task = ['continue', 'wait', 'renew', 'result', 'release'].includes(action);
  if (!task && !['resume', 'read', 'context', 'locate', 'change'].includes(action))
    throw Error('仅支持 resume、context、read、change、locate、continue、wait、renew、result、release');
  const { origin, state } = await workspaceService();
  if (state !== 'ready') throw Error('尚未连接当前项目的创作空间，请先启动快剪');
  const write = task || action === 'change' || action === 'locate';
  const query = new URLSearchParams({ action, id, version, token });
  if (action === 'resume' && process.argv.length < 6) query.delete('version');
  let body;
  if (task) {
    const input = ['continue', 'wait'].includes(action)
      ? { id: id || undefined }
      : JSON.parse(readFileSync(0, 'utf8'));
    body = JSON.stringify({ ...input, action });
    query.set('action', 'agent');
  } else if (write) body = readFileSync(0);
  const res = await fetch(origin + '/api/workspace?' + query, {
    method: write ? 'POST' : 'GET',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body,
    redirect: 'error',
  });
  const result = await res.json();
  console.log(JSON.stringify(result));
  if (!res.ok || result.error) process.exitCode = 1;
} catch (e) {
  console.error(e.cause?.code || e.message);
  process.exitCode = 1;
}
