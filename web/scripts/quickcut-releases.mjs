import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { parts } from './release-files.mjs';
import { atomic, read } from './shared-install.mjs';
import { projectRoot } from './workspace-service.mjs';

const repo = 'jasonxu591-cmd/linktimes-quickcut';
const repoId = 1485849132;
const api = 'https://api.github.com/repos/' + repo;
const maxSize = 32 * 1024 * 1024;
const number = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/;
export const current = read(join(projectRoot, 'web/package.json')).version;
export const stateDir = join(projectRoot, '.workflow', 'updates');
const cachePath = join(stateDir, 'latest.json');
export const resultFile = join(stateDir, 'result.json');
const filename = (version) => 'linktimes-quickcut-' + version + '.json.gz';
const digest = (data) => 'sha256:' + createHash('sha256').update(data).digest('hex');
export const newer = (a, b) => {
  if (!number.test(a) || !number.test(b)) throw Error('版本号格式无效');
  const right = b.split('.');
  return (
    (a
      .split('.')
      .map((v, i) => Number(v) - Number(right[i]))
      .find(Boolean) || 0) > 0
  );
};

async function bytes(response, limit) {
  if (!response.ok) throw Error('GitHub 请求失败（' + response.status + '）');
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > limit) throw Error('发行数据超过大小限制');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
const json = async (res) => JSON.parse((await bytes(res, 1024 * 1024)).toString());
export async function latest(request = fetch) {
  const options = {
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Linktimes-QuickCut' },
  };
  const info = await json(await request(api, options));
  if (info.id !== repoId || info.full_name !== repo) throw Error('快剪发布仓库不匹配');
  const response = await request(api + '/releases/latest', options);
  if (response.status === 404) return { status: 'empty' };
  const release = await json(response);
  const tag = release.tag_name;
  const version = tag?.replace(/^v/, '');
  if (release.draft || release.prerelease || !number.test(version)) throw Error('未找到有效的稳定版标签');
  const details = { version, link: 'https://github.com/' + repo + '/releases/tag/' + tag };
  if (!newer(version, current)) return { ...details, status: 'current' };
  const name = filename(version);
  const asset = release.assets?.find((a) => a.name === name);
  if (
    !asset ||
    asset.state !== 'uploaded' ||
    !/^sha256:[a-f0-9]{64}$/.test(asset.digest) ||
    !Number.isSafeInteger(asset.id) ||
    !Number.isSafeInteger(asset.size) ||
    asset.size < 1 ||
    asset.size > maxSize
  )
    return { ...details, status: 'incomplete' };
  return { ...details, status: 'available', asset: asset.id, size: asset.size, digest: asset.digest };
}

let running;
export function checkUpdates(force = false) {
  if (running) return running;
  if (!force && existsSync(cachePath)) {
    try {
      const cached = read(cachePath),
        age = Date.now() - cached.checked;
      if (cached.current === current && age >= 0 && age < (cached.status === 'error' ? 3600000 : 86400000))
        return Promise.resolve(cached);
    } catch {}
  }
  running = (async () => {
    let update;
    try {
      update = await latest();
    } catch (e) {
      update = {
        status: 'error',
        message: e.message === 'fetch failed' ? '无法连接 GitHub，请检查网络后重试' : e.message,
      };
    }
    const result = { ...update, current, checked: Date.now() };
    mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    atomic(cachePath, JSON.stringify(result));
    return result;
  })().finally(() => {
    running = null;
  });
  return running;
}

export function pack(root, output) {
  const pkg = read(join(root, 'web/package.json'));
  if (pkg.name !== 'linktimes-quickcut' || !number.test(pkg.version)) throw Error('无效的快剪版本');
  const files = [];
  function add(path) {
    const file = join(root, path),
      stat = lstatSync(file);
    if (stat.isDirectory()) {
      for (const entry of readdirSync(file).sort())
        if (entry !== '.DS_Store' && entry !== '__pycache__') add(path + '/' + entry);
    } else if (stat.isFile()) files.push([path, readFileSync(file).toString('base64')]);
    else throw Error('发行目录包含链接或特殊文件');
  }
  for (const path of parts) add(path);
  const raw = Buffer.from(JSON.stringify({ name: pkg.name, version: pkg.version, files }));
  if (raw.length > 128 * 1024 * 1024) throw Error('发行内容过大');
  const data = gzipSync(raw);
  if (data.length > maxSize) throw Error('发行包过大');
  mkdirSync(output, { recursive: true });
  const file = join(output, filename(pkg.version));
  writeFileSync(file, data, { flag: 'wx' });
  return { file, digest: digest(data), version: pkg.version, size: data.length };
}

export async function download(release, dir, request = fetch) {
  const signal = AbortSignal.timeout(90000);
  let response = await request(api + '/releases/assets/' + release.asset, {
    signal,
    redirect: 'manual',
    headers: { Accept: 'application/octet-stream', 'User-Agent': 'Linktimes-QuickCut' },
  });
  if (response.status === 302) {
    const url = new URL(response.headers.get('location'));
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      !['release-assets.githubusercontent.com', 'objects.githubusercontent.com'].includes(url.hostname)
    )
      throw Error('发行包下载地址不受信任');
    response = await request(url, { signal, redirect: 'error' });
  }
  const data = await bytes(response, maxSize);
  if (data.length !== release.size || digest(data) !== release.digest) throw Error('发行包校验失败');
  const pkg = JSON.parse(gunzipSync(data, { maxOutputLength: 128 * 1024 * 1024 }).toString());
  if (
    pkg.name !== 'linktimes-quickcut' ||
    pkg.version !== release.version ||
    !Array.isArray(pkg.files) ||
    pkg.files.length > 10000
  )
    throw Error('发行包与版本不匹配');
  for (const [path, content] of pkg.files) {
    if (
      typeof path !== 'string' ||
      typeof content !== 'string' ||
      /[\\:\x00-\x1f]/.test(path) ||
      path.split('/').some((v) => !v || /[. ]$/.test(v)) ||
      !parts.some((item) => path === item || path.startsWith(item + '/'))
    )
      throw Error('发行文件路径无效');
    const file = join(dir, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(content, 'base64'), { flag: 'wx' });
  }
  const installed = read(join(dir, 'web/package.json'));
  if (installed.name !== pkg.name || installed.version !== pkg.version)
    throw Error('程序版本与发行标签不匹配');
}
