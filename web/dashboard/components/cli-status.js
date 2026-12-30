const button = document.querySelector('#cli-status');
const details = button.querySelector('.cli-status-details');
const guide = document.querySelector('#cli-guide');
const loginButton = guide.querySelector('[data-login]');
const labels = {
  checking: '检测中', missing: '未安装', upgrade_required: '需升级', unavailable: '无法检测',
  signed_out: '未登录', signed_in: '已连接',
};
let lastCheck = 0;
let loginPolling;

function message(value) {
  let target = guide.querySelector('[data-cli-message], [data-login-status]');
  if (!target) {
    target = document.createElement('p');
    target.dataset.cliMessage = '';
    target.setAttribute('role', 'status');
    guide.append(target);
  }
  target.textContent = value;
}

function showStatus({ state, nickname, workspace, accountId, reason }) {
  if (!Object.hasOwn(labels, state)) state = 'unavailable';
  const account = accountId ? `账号 ${accountId}` : '';
  const label = document.createElement('span');
  label.className = 'cli-status-label';
  label.textContent = state === 'signed_in' ? nickname || workspace || account || labels[state] : labels[state];
  details.replaceChildren(label);
  if (state === 'signed_in' && nickname && workspace) {
    const separator = document.createElement('span');
    separator.setAttribute('aria-hidden', 'true');
    separator.textContent = '·';
    const name = document.createElement('span');
    name.className = 'cli-status-workspace';
    name.textContent = workspace;
    details.append(separator, name);
  }
  const needsHelp = state !== 'signed_in' && state !== 'checking';
  if (needsHelp) button.setAttribute('aria-haspopup', 'dialog');
  else button.removeAttribute('aria-haspopup');
  button.dataset.state = state;
  button.title = ['Linktimes', labels[state], nickname, workspace && `公司 ${workspace}`, account].filter(Boolean).join(' · ');
  button.setAttribute('aria-label', button.title);
  if (loginButton && !loginPolling) loginButton.disabled = state === 'missing' || state === 'upgrade_required';
  if (state === 'signed_out' && reason === 'expired') message('登录已过期，点击“连接 Linktimes”重新登录。');
  else if (state === 'missing') message('尚未安装 Linktimes，请让 Agent 完成安装后重新检测。');
  else if (state === 'upgrade_required') message('请让 Agent 检查或升级 Linktimes 后重新检测。');
}

async function refreshStatus() {
  if (button.getAttribute('aria-busy') === 'true') return;
  button.setAttribute('aria-busy', 'true');
  lastCheck = Date.now();
  try {
    const response = await fetch('/api/cli-status');
    if (!response.ok) throw new Error();
    showStatus(await response.json());
  } catch {
    showStatus({ state: 'unavailable' });
  } finally {
    button.removeAttribute('aria-busy');
  }
}

function finishLogin() {
  clearTimeout(loginPolling);
  loginPolling = undefined;
  loginButton?.removeAttribute('aria-busy');
  if (loginButton) loginButton.disabled = false;
}

async function pollLogin() {
  try {
    const response = await fetch('/api/cli-login');
    if (!response.ok) throw new Error();
    const result = await response.json();
    message(result.message || '正在等待登录…');
    if (result.state === 'waiting') loginPolling = setTimeout(pollLogin, 1_500);
    else {
      finishLogin();
      if (result.state === 'succeeded') {
        if (result.status) showStatus(result.status);
        guide.close();
        void refreshStatus();
      }
    }
  } catch {
    finishLogin();
    message('连接状态暂时无法读取，请重新检测；已打开的登录页面可以继续完成。');
  }
}

loginButton?.addEventListener('click', async () => {
  if (loginButton.disabled || loginPolling) return;
  loginButton.disabled = true;
  loginButton.setAttribute('aria-busy', 'true');
  message('正在连接 Linktimes…');
  try {
    const response = await fetch('/api/cli-login', { method: 'POST' });
    if (!response.ok) throw new Error();
    const result = await response.json();
    message(result.message || '请在本机账号中心页面完成登录。');
    if (result.state === 'waiting') loginPolling = setTimeout(pollLogin, 1_000);
    else if (result.state === 'succeeded') {
      finishLogin();
      showStatus(result.status);
      guide.close();
    } else finishLogin();
  } catch {
    finishLogin();
    message('暂时无法连接，请重新检测或让 Agent 检查 Linktimes。');
  }
});

button.addEventListener('click', () => {
  if (button.getAttribute('aria-haspopup') === 'dialog') guide.showModal();
  else void refreshStatus();
});
guide.querySelector('[data-recheck]')?.addEventListener('click', () => { void refreshStatus(); });
window.addEventListener('focus', () => {
  if (Date.now() - lastCheck >= 15_000) void refreshStatus();
});
// Resume observing an existing login when a tab reloads; this never opens another ticket.
void (async () => {
  await refreshStatus();
  try {
    const response = await fetch('/api/cli-login');
    if (!response.ok) return;
    const result = await response.json();
    if (result.state === 'waiting') {
      if (loginButton) loginButton.disabled = true;
      loginButton?.setAttribute('aria-busy', 'true');
      message(result.message);
      loginPolling = setTimeout(pollLogin, 1_000);
    }
  } catch { /* The normal status check already provides a connection state. */ }
})();
