const byId = (id) => document.getElementById(id);
const hint = byId('update-hint'),
  check = byId('check-update'),
  install = byId('install-update');
const message = byId('update-message'),
  dialog = byId('update-dialog');
let release, timer, waitingSince;
async function update(action) {
  clearTimeout(timer);
  if (check) {
    check.disabled = install.disabled = true;
    if (action === 'check') message.textContent = '正在检查正式版…';
  }
  try {
    const response = await fetch(
      '/api/updates',
      action
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action, version: release?.version, digest: release?.digest }),
          }
        : {},
    );
    const result = await response.json();
    if (!response.ok) throw Error(result.error || '检查失败，请稍后重试');
    const { status, version, current } = result;
    if (hint) {
      hint.hidden = status !== 'available';
      if (!hint.hidden) hint.textContent = '快剪 ' + version + ' 已发布　查看更新 →';
      timer = setTimeout(() => update(), 3600000);
      return;
    }
    if (status === 'installing') {
      waitingSince ||= Date.now();
      message.textContent = '正在验证新版并运行测试，工作台会自动重启…';
      timer = setTimeout(() => update(), 2500);
      return;
    }
    waitingSince = 0;
    release = result;
    byId('version').textContent = 'Linktimes 快剪　v' + current;
    const messages = {
      current: '已是最新正式版',
      empty: '发布仓库暂时没有正式版',
      disabled: '仅共享安装支持在线更新',
      available: '发现新版 ' + version,
      incomplete: '新版 ' + version + ' 暂无可验证的安装包',
      error: result.message || '检查失败，请稍后重试',
    };
    message.textContent = messages[status] || '暂时无法读取版本';
    if (result.last?.status === 'failed' && result.last.version === version)
      message.textContent += ' · 上次更新未完成，' + result.last.message;
    if (
      result.last?.status === 'installed' &&
      result.last.version === current &&
      Date.now() - result.last.at < 600000
    )
      message.textContent = '更新成功，所有助手已共用当前版本';
    byId('checked').textContent = result.checked
      ? '上次检查 ' + new Date(result.checked).toLocaleString('zh-CN')
      : '';
    byId('release').hidden = !result.link;
    if (result.link) byId('release').href = result.link;
    install.hidden = status !== 'available';
  } catch (error) {
    if (hint) return;
    if (waitingSince && Date.now() - waitingSince < 1500000) {
      message.textContent = '正在重新连接快剪…';
      timer = setTimeout(() => update(), 2500);
      return;
    }
    waitingSince = 0;
    message.textContent =
      error.message === 'Failed to fetch' ? '无法连接工作台，请让助手检查服务' : error.message;
    install.hidden = true;
  } finally {
    if (check) check.disabled = install.disabled = !!waitingSince;
  }
}
if (check) {
  check.onclick = () => update('check');
  install.onclick = () => {
    byId('update-description').textContent = '从 ' + release.current + ' 更新到 ' + release.version;
    dialog.returnValue = 'cancel';
    dialog.showModal();
  };
  dialog.onclose = () => {
    if (dialog.returnValue === 'install') void update('install');
  };
}
void update();
