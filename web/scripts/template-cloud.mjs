import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
  allowed,
  digest,
  limit,
  unpack,
  compareVersions,
  splitDownload,
} from './template-package.mjs';
import { readTemplates, templateRoot } from './template-catalog.mjs';

const fail = (message) => {
  throw new RangeError(message);
};

export function pack(dir) {
  const files = [];
  let size = 0;
  function visit(prefix) {
    for (const item of readdirSync(join(dir, prefix), { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : 1,
    )) {
      const path = prefix + item.name;
      if (item.name.startsWith('.') || item.isSymbolicLink()) continue;
      if (item.isDirectory() && (path === 'assets' || prefix.startsWith('assets/'))) {
        visit(path + '/');
      } else if (item.isFile() && allowed(path)) {
        const file = join(dir, path);
        size += statSync(file).size;
        if (size > limit || files.length >= 128) fail('模板包过大');
        const bytes = readFileSync(file);
        if (
          !/\.(jpg|png|gif|webp|jpeg|wav)$/.test(path) &&
          /\/Users\/|\/Volumes\/|\/home\/[^/]+\/|[A-Za-z]:\\Users\\|ltak_[\w-]{43}|-----BEGIN .*PRIVATE KEY-----/.test(
            bytes.toString(),
          )
        )
          fail(path + ' 包含本机路径或凭据，请先移除');
        files.push({ path, base64: bytes.toString('base64') });
      }
    }
  }
  visit('');
  return Buffer.from(JSON.stringify({ format: 'quickcut/1', files }));
}

export function install(pkg, root = templateRoot, catalog = readTemplates(), write = false, previous = null) {
  const { manifest: m, data } = pkg;
  const keys = (t) => [t.id, t.name, ...(t.aliases ?? [])].map((s) => s.normalize().toLowerCase());
  const names = new Set(keys(m));
  const dest = join(root, m.id);
  if (previous) {
    if (previous.dir !== dest || previous.id !== m.id || compareVersions(m.version, previous.version) <= 0)
      fail('更新来源或版本不匹配');
    if (digest(pack(dest)) !== previous.localSha) fail('本地模板有修改，已停止更新，原文件未变');
    for (const file of readdirSync(dest, { recursive: true, withFileTypes: true })) {
      if (file.isDirectory() || file.name === '.DS_Store') continue;
      const path = join(file.parentPath, file.name)
        .slice(dest.length + 1)
        .replaceAll('\\', '/');
      if (!file.isFile() || !allowed(path)) fail('模板目录有额外文件，请先备份并移出后再更新');
    }
  }
  if (
    (!previous && existsSync(dest)) ||
    catalog.some((t) => (!previous || t.dir !== previous.dir) && keys(t).some((k) => names.has(k)))
  )
    fail('已有相同 ID、名称或别名，未覆盖本地模板');
  for (const id of m.dependsOn ?? []) if (!catalog.some((t) => t.id === id)) fail('缺少依赖模板 ' + id);
  for (const [file, bytes] of data) {
    if (!/\.m?js$/.test(file)) continue;
    for (const [, path] of bytes.toString().matchAll(/(?:from\s*|import\s*\(?\s*)['"](\.\.?\/[^'"]+)['"]/g)) {
      if (
        path.startsWith('./')
          ? !data.has(path.slice(2))
          : !/^\.\.\/(?:[\w-]+\.mjs|\.\.\/web\/(?:scripts|assets|node_modules\/openfilm)\/[\w./-]+\.mjs)$/.test(
              path,
            ) ||
            path.slice(10).includes('..') ||
            !existsSync(resolve(dest, path))
      )
        fail('缺少兼容的快剪脚本，请检查模板或升级Linktimes 快剪');
    }
  }
  if (!write) return;
  mkdirSync(root, { recursive: true });
  const temp = mkdtempSync(join(root, '.install-'));
  try {
    for (const [path, bytes] of data) {
      const file = join(temp, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, bytes, { flag: 'wx' });
    }
    if (!previous) renameSync(temp, dest);
    else {
      const backups = join(root, '..', '.workflow', 'template-backups');
      mkdirSync(backups, { recursive: true, mode: 0o700 });
      const backup = join(mkdtempSync(join(backups, m.id + '-')), previous.version);
      renameSync(dest, backup);
      try {
        renameSync(temp, dest);
      } catch (error) {
        renameSync(backup, dest);
        throw error;
      }
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

async function read(stream) {
  let size = 0;
  const chunks = [];
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > limit + 100) fail('模板包不能超过 10 MB');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function transfer(req) {
  const { kind, confirm, id } = req.headers;
  let bytes;
  if (kind === 'export') {
    const local = readTemplates().find(template => template.id === id);
    if (!local) fail('找不到模板');
    bytes = pack(local.dir);
    if (unpack(bytes).data.get('preview.html')?.toString().includes('preview.mp4')) {
      // The portable format excludes videos. Keep an offline preview in the exported copy.
      const raw = JSON.parse(bytes);
      const cover = raw.files.some(file => file.path === 'thumbnail.jpg') ? 'thumbnail.jpg' : 'preview.jpg';
      const html = '<!doctype html><meta charset="utf-8"><img src="' + cover + '" style="width:100%;height:95vh;object-fit:contain" alt="模板预览">';
      raw.files.find(file => file.path === 'preview.html').base64 = Buffer.from(html).toString('base64');
      bytes = Buffer.from(JSON.stringify(raw));
    }
  } else if (kind === 'file') {
    ({ bytes } = splitDownload(await read(req)));
  } else fail('仅支持本机模板包导入和导出');
  const pkg = unpack(bytes);
  if (confirm && confirm !== pkg.sha) fail('模板内容已变化，请重新确认');
  const { name, version } = pkg.manifest;
  let previous;
  if (kind === 'file') {
    const catalog = readTemplates();
    const current = catalog.find(t => t.id === pkg.manifest.id);
    if (current) {
      const localSha = digest(pack(current.dir));
      if (confirm && req.headers.base !== localSha) fail('本地模板已变化，请重新确认');
      previous = { ...current, localSha };
    } else if (confirm && req.headers.base) fail('本地模板已变化，请重新确认');
    install(pkg, templateRoot, catalog, !!confirm, previous);
  } else if (confirm) return bytes;
  return { name, version, prior: previous?.version, base: previous?.localSha, sha: pkg.sha, files: [...pkg.data.keys()] };
}
