import { reviewProject } from './edit-review.mjs';
import { readFileSync, mkdirSync, copyFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname, join, extname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import openfilmPackage from 'openfilm/package.json' with { type: 'json' };
import { cli, root, probe } from './common.mjs';
import { trackProject } from './project-status.mjs';

const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const json = value => JSON.stringify(value).replace(/</g, '\\u003c');
const time = n => {
  const ms = Math.round(n * 1000);
  return `${String(Math.floor(ms / 3600000)).padStart(2,'0')}:${String(Math.floor(ms / 60000) % 60).padStart(2,'0')}:${String(Math.floor(ms / 1000) % 60).padStart(2,'0')}.${String(ms % 1000).padStart(3,'0')}`;
};
const positive = n => Number.isFinite(n) && n > 0;

export function build(configPath, outputPath) {
  const source = resolve(configPath);
  const config = JSON.parse(readFileSync(source, 'utf8'));
  const base = dirname(source);
  const out = resolve(outputPath);
  // Never overwrite a project edited in Studio. Build to a new directory for each revision.
  if (existsSync(join(out, 'film.html'))) throw new Error('输出项目已存在。请指定新的输出目录，保留 Studio 的手动修改。');
  if (!Array.isArray(config.segments) || !config.segments.length) throw new Error('segments 不能为空');
  const width = config.width ?? 1080, height = config.height ?? 1920;
  if (![width,height].every(n => Number.isInteger(n) && n > 0 && n % 2 === 0)) throw new Error('画面尺寸必须为正偶数');
  const voicePath = resolve(base, config.voiceover);
  const voice = probe(voicePath);
  if (!voice.streams.some(s => s.codec_type === 'audio')) throw new Error('配音文件没有音轨');
  const duration = Number(voice.format.duration);
  if (!positive(duration)) throw new Error('配音时长无效');
  let end = 0;
  const shots = config.segments.map((s, i) => {
    if (typeof s.text !== 'string' || (!config.allowSilentShots && !s.text.trim())) throw new Error(`第 ${i+1} 段文案为空`);
    if (!Number.isFinite(s.start) || !Number.isFinite(s.end) || Math.abs(s.start-end) > 0.001 || s.end <= s.start) throw new Error(`第 ${i+1} 段时间必须连续且递增`);
    const file = resolve(base, s.file);
    const media = probe(file);
    if (!media.streams.some(stream => stream.codec_type === 'video')) throw new Error(`第 ${i+1} 段素材没有视频流`);
    const input = s.in ?? 0;
    const length = s.end-s.start;
    if (!Number.isFinite(input) || input < 0 || input+length > Number(media.format.duration)+0.04) throw new Error(`第 ${i+1} 段原素材长度不足或入点无效`);
    if (s.position && !/^\d+(?:\.\d+)?% \d+(?:\.\d+)?%$/.test(s.position)) throw new Error('position 请使用 50% 50% 格式');
    end = s.end;
    const {subStart=s.start,subEnd=s.end,gain=1}=s;
    if(![subStart,subEnd,gain].every(Number.isFinite)||gain<0||gain>1||subStart<s.start-.001||subEnd>s.end+.001||subStart>=subEnd)
      throw Error('请核对字幕区间和原声音量');
    return { ...s, subStart,subEnd,gain,file, in: input, length, asset: `assets/shot-${i+1}${extname(file)}` };
  });
  if (Math.abs(end-duration) > 0.08) throw new Error(`字幕/镜头结束 ${end}s 与配音 ${duration}s 不一致（容差 0.08s）`);
  const finalDuration = end;
  mkdirSync(join(out, 'assets'), { recursive: true });
  const voiceAsset = `assets/voiceover${extname(voicePath)}`;
  copyFileSync(voicePath, join(out,voiceAsset));
  for (const s of shots) copyFileSync(s.file, join(out,s.asset));
  const vtt = 'WEBVTT\n\nNOTE Each cue is one subtitle, as cut by hand in OpenFilm Studio.\n\n' + shots.filter(s=>s.text.trim()).map((s,i) => `${i+1}\n${time(s.subStart)} --> ${time(s.subEnd)}\n${s.text}\n`).join('\n');
  writeFileSync(join(out,voiceAsset.replace(/\.[^.]+$/,'.vtt')), vtt);
  writeFileSync(join(out,'subtitles.srt'), shots.filter(s=>s.text.trim()).map((s,i) => `${i+1}\n${time(s.subStart).replace('.',',')} --> ${time(s.subEnd).replace('.',',')}\n${s.text}\n`).join('\n'));
  let musicTrack = '';
  if (config.music) {
    const musicPath = resolve(base,config.music);
    const offset=config.musicOffset??0,gain=config.musicGain??.08;
    if(!Number.isFinite(offset)||offset<0||!Number.isFinite(gain)||gain<0||gain>1)throw Error('音乐设置无效');
    const musicInfo = probe(musicPath);
    if (!musicInfo.streams.some(s => s.codec_type === 'audio') || Number(musicInfo.format.duration)+.001 < offset+finalDuration) throw new Error('背景音乐必须包含音轨且长度不短于成片');
    const asset = `assets/music${extname(musicPath)}`;
    copyFileSync(musicPath,join(out,asset));
    musicTrack = `<section><audio id="music" src="${asset}#t=${offset},${offset+finalDuration}" volume="${gain}" overrides='[{"fade":[0.4,0.8]}]'></audio></section>`;
  }
  for(const [i,fx] of (config.effects||[]).entries()){
    const file=resolve(base,fx.file),info=probe(file);
    if(!info.streams.some(s=>s.codec_type==='audio')||![fx.at,fx.seconds,fx.gain].every(Number.isFinite)||
      fx.at<0||fx.seconds<=0||fx.at+fx.seconds>finalDuration+.001||fx.seconds>Number(info.format.duration)+.001||
      fx.gain<0||fx.gain>1)throw Error('音效选段或音量无效');
    const asset='assets/effect-'+i+extname(file);
    copyFileSync(file,join(out,asset));
    musicTrack+='<section><audio id="fx-'+i+'" src="'+escape(asset)+'#t=0,'+fx.seconds+'" at="'+fx.at+'" volume="'+fx.gain+'"></audio></section>';
  }
  // VTT remains the source of truth. Studio's native subtitles are exported with --subtitles.
  writeFileSync(join(out,'overlay.html'), `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box}body{margin:0;overflow:hidden;font-family:"PingFang SC",Arial,sans-serif;color:white}
  #graphics{position:absolute;top:0;left:0;width:1080px;height:${height*1080/width}px;transform:scale(${width/1080});transform-origin:top left}
  #badge{position:absolute;top:100px;left:64px;font-size:26px;letter-spacing:3px;background:#152c39cc;padding:16px 24px;border-radius:30px}
  #title{position:absolute;top:180px;left:64px;right:64px;font-size:64px;font-weight:800;text-shadow:0 3px 16px #0009;line-height:1.2}
  #cta{position:absolute;bottom:360px;left:64px;right:64px;background:#d7ff63;color:#172422;border-radius:28px;padding:36px;font-size:48px;font-weight:800;text-align:center}
  #note{position:absolute;bottom:60px;left:64px;font-size:23px;color:#fff9}
  </style></head><body><div id="graphics"><div id="badge">${escape(config.badge ?? 'PRODUCT FILM')}</div><div id="title">${escape(config.title ?? '产品演示')}</div><div id="cta">${escape(config.cta ?? '了解更多')}</div><div id="note">${escape(config.disclaimer ?? '')}</div></div>
  <script>window.film={duration:${finalDuration},frame(t){document.querySelector('#cta').style.opacity=t>=${Math.max(0,finalDuration-3)}?'1':'0';document.querySelector('#title').style.opacity=t<3?'1':'0'},ready:document.fonts.ready};</script></body></html>`);
  if(config.callouts?.length){
    const elements=config.callouts.map(x=>{
      if(!Number.isFinite(x.start)||!Number.isFinite(x.end)||x.start<0||x.end>finalDuration||x.start>=x.end||
         !['top','middle','lower'].includes(x.position))throw Error('引导时间或位置无效');
      const y={top:14,middle:45,lower:68}[x.position];
      return '<div hidden data-start="'+x.start+'" data-end="'+x.end+'" style="top:'+y+'%">'+
        escape(x.text)+(x.arrow===true?' ↓':'')+'</div>';
    });
    writeFileSync(join(out,'overlay.html'),`<!doctype html><meta charset="utf-8"><style>body{margin:0}
      div{position:absolute;left:8%;max-width:70%;font:bold 4.1vw/1.3 sans-serif;background:#10202deb;color:white;padding:1vw 2vw;border-radius:1vw}</style>
      ${elements.join('')}<script>window.film={duration:${finalDuration},frame(t){document.querySelectorAll('div').forEach(d=>d.hidden=t<+d.dataset.start||t>=+d.dataset.end)},ready:document.fonts.ready}</script>`);
  }
  writeFileSync(join(out,'film.html'), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=${width}, height=${height}"><style>.footage{object-fit:cover}</style></head><body>
  ${config.clean && !config.callouts?.length ? '' : `<section><iframe id="overlay" src="overlay.html#t=0,${finalDuration}"></iframe></section>`}
  <section>${shots.map((s,i) => `<video id="shot-${i+1}" src="${s.asset}#t=${s.in},${Number((s.in+s.length).toFixed(3))}" at="${s.start}" ${s.originalSound?'volume="'+s.gain+'"':'muted'} class="footage" style="object-position:${s.position ?? '50% 50%'}"></video>`).join('\n')}</section>
  <section><audio id="voiceover" src="${voiceAsset}#t=0,${finalDuration}" volume="1"></audio></section>
  ${musicTrack}</body></html>`);
  writeFileSync(join(out,'manifest.json'), JSON.stringify({ createdAt:new Date().toISOString(), config:relative(root,source), openfilm:openfilmPackage.version, subtitleAlignment:'manual', width,height,duration:finalDuration,segments:shots.map(({file,...s})=>({...s,source:file})), originalConfig:config },null,2));
  reviewProject(out);
  console.log(`已生成 OpenFilm 项目：${out}\n时长：${finalDuration}s / 镜头：${shots.length}\n预览：npm --prefix web run preview -- "${relative(root,out)}"\n导出：npm --prefix web run render -- "${relative(root,out)}" --subtitles`);
  return out;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) cli(() => {
  const [, ,config = 'demo/project.json', output = `output/build-${Date.now()}`] = process.argv;
  const out = resolve(root, output);
  trackProject(out, '生成剪辑工程', () => build(resolve(root, config), out));
});
