import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const templateRoot = process.env.LINKTIMES_QUICKCUT_TEMPLATE_ROOT
  ? resolve(process.env.LINKTIMES_QUICKCUT_TEMPLATE_ROOT)
  : fileURLToPath(new URL('../../templates/', import.meta.url));

export function readTemplates() {
  const templates = [];
  let folders;
  try {
    folders = readdirSync(templateRoot, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return templates;
    throw error;
  }
  for (const folder of folders) {
    if (!folder.isDirectory() || folder.name.startsWith('.install-')) continue;
    const dir = join(templateRoot, folder.name);
    try {
      const manifest = JSON.parse(readFileSync(join(dir, 'template.json'), 'utf8'));
      templates.push({ ...manifest, dir });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return templates;
}
