import {agentResult} from './agent-result.mjs';
import {reviewTicket, wakePayload} from './listener-brief.mjs';
// A host can own these pipes or set its own loopback wake endpoint before starting the dashboard.
import { createInterface } from 'node:readline';
import { workspaceService } from './workspace-service.mjs';
import { setTimeout as wait } from 'node:timers/promises';
const id = process.argv[2] || undefined;
const endpoint = process.env.LINKTIMES_QUICKCUT_AGENT_URL;
let url;
if (endpoint) {
  url = new URL(endpoint);
  if (
    url.protocol !== 'http:' ||
    url.hostname !== '127.0.0.1' ||
    !url.port ||
    url.username ||
    url.password ||
    url.hash
  )
    throw Error('唤醒地址只支持受信任的本机 HTTP 服务');
}
const reviewEndpoint=process.env.LINKTIMES_QUICKCUT_REVIEW_URL;
const reviewUrl=reviewEndpoint?new URL(reviewEndpoint):null;
if(reviewUrl&&(reviewUrl.protocol!=='http:'||reviewUrl.hostname!=='127.0.0.1'||!reviewUrl.port||
  reviewUrl.username||reviewUrl.password||reviewUrl.hash))throw Error('评审地址仅支持受信任的本机 HTTP 服务');
const channel = url ? null : createInterface({ input: process.stdin, terminal: false });
const replies = channel?.[Symbol.asyncIterator]();
const write = (value) => {
  if (!url) process.stdout.write(JSON.stringify(value) + '\n');
};
let current;
async function call(origin, input) {
  const res = await fetch(origin + '/api/workspace?action=agent', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    redirect: 'error',
    signal: AbortSignal.timeout(26000),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || '无法同步待办');
  return data;
}
async function release() {
  if (current)
    await call(current.origin, { ...current.ticket, action: 'release', message: '自动处理已中断' }).catch(
      () => {},
    );
}
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await release();
  process.exit(0);
}
channel?.once('close', stop);
process.once('disconnect', stop);
process.once('SIGTERM', stop);
process.once('SIGINT', stop);

async function wake(origin, ticket, review) {
  const { task } = ticket;
  // Keep the claim private to this bridge. The host reads the approved project through the local API.
  const response = await fetch(review&&reviewUrl?reviewUrl:url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(wakePayload(origin, ticket)),
    signal: AbortSignal.timeout(78000),
    redirect: 'error',
  });
  if (!response.ok) throw Error('宿主没有接受任务');
  const result = await response.json();
  if (result.task !== task || !['result', 'release'].includes(result.action)) throw Error('宿主响应无效');
  return result;
}
async function nextReply(ms) {
  let timer;
  try {
    const reply = await Promise.race([
      replies.next(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('等待宿主响应超时')), ms);
      }),
    ]);
    if (reply.done) throw Error('宿主已退出');
    return JSON.parse(reply.value);
  } finally {
    clearTimeout(timer);
  }
}
while (!stopping) {
  try {
    const { origin, state } = await workspaceService();
    if (state !== 'ready') {
      await wait(2500);
      continue;
    }
    const ticket = await call(origin, { action: 'wait', id });
    if (!ticket.available) continue;
    current = { origin, ticket };
    const review=reviewTicket(ticket);
    const separate=reviewUrl&&review;
    if(!separate)write({event:'task',ticket:review??ticket});
    while (current) {
      const input = url||separate ? await wake(origin, ticket, review) : await nextReply(ticket.expires - Date.now());
      if (input.task !== ticket.task || !['release', 'renew', 'result'].includes(input.action))
        throw Error('任务或操作不匹配');
      const result = await call(origin, agentResult(ticket,input));
      write({ event: input.action, task: ticket.task, ...result });
      if (input.action === 'renew') ticket.expires = result.expires;
      else current = null;
    }
  } catch (error) {
    write({ event: 'error', message: error.message });
    await release();
    if (!url && current) process.exit(1);
    current = null;
    await wait(2000);
  }
}
