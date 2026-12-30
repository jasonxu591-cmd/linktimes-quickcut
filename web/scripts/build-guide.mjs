// Maintainer tool. Provide markdown-it via NODE_PATH when rebuilding the
// checked-in offline copy. Readers never load a parser or a remote script.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const markdown = createRequire(import.meta.url)('markdown-it')({html:true});
const docs = new URL('../../docs/',import.meta.url);
const source = readFileSync(new URL('使用教程.md',docs),'utf8');
const version = JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version;
const sections = [];
const body = markdown.render(source).replace(/<h([123])>([^<]+)<\/h\1>/g,(_,level,title)=>{
  const label = markdown.utils.escapeHtml(title);
  if(level==='2')sections.push(label);
  return '<h'+level+' id="'+label+'">'+label+'</h'+level+'>';
}).replace(/<table>[\s\S]*?<\/table>/g,t=>'<div class="grid">'+t+'</div>');
const nav = sections.map((title,i)=>'<a href="#'+title+'"><span>'+String(i+1).padStart(2,'0')+'</span>'+title+'</a>').join('\n');
writeFileSync(new URL('guide.html',docs),`<!doctype html>
<!-- Generated from 使用教程.md by web/scripts/build-guide.mjs -->
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>领拓快剪使用手册 · ${version}</title>
<link rel="stylesheet" href="guide.css">
<script src="guide.js" defer></script>
</head>
<body id="top">
<header><div><a href="#top"><i></i>领拓快剪</a><span>剪辑工作台　/　使用手册</span><b>v${version}</b></div></header>
<main>
<nav aria-label="章节"><strong>手册目录</strong>
${nav}
<a href="#top">↑　返回开头</a>
</nav>
<article>
${body}
<footer><a href="#top">↑　返回开头</a>　 · 　LinkTimes QuickCut　${version}</footer>
</article>
</main>
</body></html>\n`);
