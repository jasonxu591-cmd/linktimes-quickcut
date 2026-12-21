// Entirely synthetic local media; this check never calls a cloud generation service.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from './build.mjs';
import { cli, openfilm, requireMediaTools, run, webRoot } from './common.mjs';

cli(() => {
  requireMediaTools();
  const testRoot = join(webRoot, 'test-results');
  run(process.execPath, ['-e', 'require("node:fs").mkdirSync(process.argv[1],{recursive:true})', testRoot]);
  const workspace = mkdtempSync(join(testRoot, 'workflow-'));
  const video = join(workspace, 'source.mp4');
  const audio = join(workspace, 'test-tone.wav');
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0x0e7480:s=360x640:r=24', '-t', '2', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video]);
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=48000', '-t', '2', '-af', 'volume=0.06', audio]);
  const config = join(workspace, 'project.json');
  writeFileSync(config, JSON.stringify({
    title: 'Linktimes 快剪', badge: '本地流程验证', cta: '预览、修改、导出',
    disclaimer: '合成测试素材', width: 360, height: 640, voiceover: 'test-tone.wav',
    segments: [{ text: 'Linktimes 快剪流程验证', start: 0, end: 2, file: 'source.mp4', in: 0 }],
  }, null, 2));
  const out = build(config, join(workspace, 'preview'));
  openfilm(['render', '--subtitles', '--workers', '1'], out);
  run(process.execPath, [join(webRoot, 'scripts/verify.mjs'), out]);
  console.log(`本地剪辑、字幕与导出流程验证完成：${out}`);
});
