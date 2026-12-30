import { join, extname } from 'node:path';
import { lstatSync, readFileSync } from 'node:fs';
import { openableProject } from './project-status.mjs';
import { digest, readJSON } from './workspace-model.mjs';

const { readFilmFile, kindOf, clipSpan } = await import(
  new URL('./plugins/film/lib/film-doc.mjs', import.meta.resolve('openfilm/package.json'))
);
const mime = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};
function local(folder, file) {
  const parts = file.replace(/^\.\//, '').split('/');
  if (parts.some((p) => !p || p.startsWith('.') || p.includes('\\'))) return;
  for (const part of parts) {
    folder = join(folder, part);
    const stat = lstatSync(folder, { throwIfNoEntry: false });
    if (!stat || stat.isSymbolicLink()) return;
  }
  const stat = lstatSync(folder);
  if (stat.isFile()) return { path: folder, size: stat.size, mtime: stat.mtimeMs };
}
function readCues(path, clip) {
  const seconds = (s) =>
    s
      .trim()
      .split(':')
      .reduce((t, v) => t * 60 + Number(v), 0);
  return readFileSync(path, 'utf8')
    .replaceAll('\r', '')
    .split(/\n\n+/)
    .flatMap((block) => {
      const lines = block.split('\n'),
        i = lines.findIndex((l) => l.includes(' --> '));
      if (i < 0) return [];
      const [from, to] = lines[i].split(' --> ').map((t) => seconds(t.split(' ')[0]));
      const start = Math.max(clip.start, clip.start + (from - clip.offset) / clip.speed);
      const end = Math.min(clip.end, clip.start + (to - clip.offset) / clip.speed);
      return end > start
        ? [
            {
              start,
              end,
              text: lines
                .slice(i + 1)
                .join('\n')
                .trim(),
              track: clip.id,
            },
          ]
        : [];
    });
}
// Only expose media referenced by the parsed project. Never serve arbitrary project files.
export function filmInfo(id, version) {
  const folder = openableProject(id, version || undefined);
  if (!folder) return null;
  const source = local(folder, 'film.html');
  if (!source) return null;
  const files = [],
    clips = [],
    cues = [],
    fingerprint = [source];
  let simple = true,
    stage;
  try {
    const { doc } = readFilmFile(readFileSync(source.path, 'utf8'));
    stage = doc.stage;
    const manifest = readJSON(folder, 'manifest.json', {});
    const timelineCaptions = doc.tracks.some(track=>track.captions);
    for (const track of doc.tracks) {
      if (track.hidden) continue;
      if (track.captions) {
        const src=track.captions.src;
        const file=typeof src==='string' && src.endsWith('.vtt') && local(folder,src);
        if (!file) simple=false;
        else {
          fingerprint.push(file);
          cues.push(...readCues(file.path,{start:0,end:Infinity,speed:1,offset:0,id:src}));
        }
      }
      for (const c of track.clips) {
        if (c.disabled) continue;
        const kind = kindOf(c),
          type =
            mime[
              extname(c.src || '')
                .slice(1)
                .toLowerCase()
            ];
        if (
          !type ||
          !['video', 'sound', 'still'].includes(kind) ||
          c.reverse ||
          c.box ||
          c.speed > 16 ||
          c.time?.length !== 2
        ) {
          simple = false;
          continue;
        }
        const file = local(folder, c.src);
        if (!file) {
          simple = false;
          continue;
        }
        const start = c.at ?? 0,
          end = start + clipSpan(c).length;
        const key = files.push({ ...file, type }) - 1;
        const segment = manifest.segments?.find((s) => s.asset === c.src);
        const clip = {
          key,
          kind,
          id: c.id || 'clip-' + key,
          start,
          end,
          offset: c.time[0],
          speed: c.speed || 1,
          volume: track.muted ? 0 : (c.volume ?? 1),
          uid: segment?.uid,
          position: c.style?.match(/object-position:\s*(\d+% \d+%)/)?.[1],
        };
        clips.push(clip);
        if (kind === 'sound') {
          const subtitle = local(folder, c.src.replace(/\.[^.]+$/, '.vtt'));
          if (subtitle) {
            fingerprint.push(subtitle);
            if (!timelineCaptions) cues.push(...readCues(subtitle.path, clip));
          }
        }
      }
    }
  } catch {
    simple = false;
  }
  const pictures = clips.filter((c) => c.kind !== 'sound').sort((a, b) => a.start - b.start);
  if (!pictures.length || pictures.some((p, i) => i && p.start < pictures[i - 1].end - 0.001)) simple = false;
  const duration = Math.max(0, ...clips.map((c) => c.end));
  return {
    files,
    view: {
      stage,
      simple,
      duration,
      clips,
      cues,
      revision: digest([fingerprint, files]),
      updatedAt: source.mtime,
    },
  };
}
