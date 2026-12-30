import { createHash } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const projectRoot = await realpath(fileURLToPath(new URL('../../', import.meta.url)));
export const launcherProject = createHash('sha256')
  .update(process.platform === 'win32' ? projectRoot.replaceAll('\\', '/').toLowerCase() : projectRoot)
  .digest('hex');
export const defaultPort = Number(
  process.env.LINKTIMES_QUICKCUT_PORT ?? process.env.WORKFLOW_DASHBOARD_PORT ?? 4319,
);

// An old dashboard can serve new static files while lacking the workspace API.
export async function probe(origin) {
  const options = { redirect: 'error', signal: AbortSignal.timeout(1800) };
  const response = await fetch(origin + '/api/launcher-ready', {
    ...options,
    headers: { 'x-quickcut-project': launcherProject },
  }).catch((error) => {
    if (error.cause?.code === 'ECONNREFUSED') return null;
    throw error;
  });
  if (!response) return 'free';
  if (response.status !== 204) return 'occupied';
  // This ID can never be an archive. A stale editor selection must not fail the readiness probe.
  const api = await fetch(origin + '/api/workspace?action=context&id=__launcher__', options);
  if (!api.ok || !api.headers.get('content-type')?.includes('application/json')) return 'occupied';
  const page = await fetch(origin + '/tasks', options);
  return page.ok && (await page.text()).includes('id="create-project"') ? 'ready' : 'occupied';
}

export async function workspaceService(port = defaultPort) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('工作台端口无效');
  const fallback = 20000 + (parseInt(launcherProject.slice(0, 4), 16) % 20000);
  let free;
  for (const candidate of new Set([port, fallback])) {
    const origin = 'http://127.0.0.1:' + candidate;
    const state = await probe(origin);
    if (state === 'ready') return { origin, port: candidate, state };
    if (state === 'free') free ??= { origin, port: candidate, state };
  }
  if (free) return free;
  throw Error('快剪端口和备用端口均被占用，请为当前项目配置其他端口');
}
