// Lightweight timing preview. Studio remains authoritative for effects and layout.
export function player(film, media, select, notice) {
  const $ = (id) => document.getElementById(id);
  const pictures = film.clips.filter((c) => c.kind !== 'sound').sort((a, b) => a.start - b.start);
  const sounds = film.clips.filter((c) => c.kind === 'sound');
  const time = (t) =>
    String(Math.floor(t / 60)).padStart(2, '0') + ':' + (t % 60).toFixed(2).padStart(5, '0');
  let t = 0,
    playing = false,
    last,
    raf,
    idx = -1,
    from = null,
    box = false,
    origin,
    cue;
  $('screen').innerHTML =
    '<div id="frame"><div id="area" hidden></div><button id="sub" hidden></button></div><span id="stamp"></span>';
  const frame = $('frame'),
    slider = $('seek'),
    sub = $('sub'),
    area = $('area');
  frame.style.aspectRatio = film.stage.w + '/' + film.stage.h;
  slider.max = film.duration;
  const nodes = new Map();
  function element(c) {
    if (nodes.has(c)) return nodes.get(c);
    const el = document.createElement(c.kind === 'sound' ? 'audio' : c.kind === 'still' ? 'img' : 'video');
    el.src = media(c);
    el.playsInline = true;
    el.preload = 'auto';
    el.onerror = () => {
      pause();
      notice('浏览器无法解码这段媒体，请使用 Studio 核对。');
    };
    if (c.kind !== 'still') {
      el.volume = Math.min(c.volume, 1);
      el.muted = !el.volume;
      el.playbackRate = c.speed;
    }
    if (c.position) el.style.objectPosition = c.position;
    nodes.set(c, el);
    return el;
  }
  function pause() {
    playing = false;
    cancelAnimationFrame(raf);
    $('play').textContent = '▶';
    for (const el of nodes.values()) el.pause?.();
  }
  let backdrop = '';
  function show() {
    const at = Math.min(t, film.duration - 0.00001);
    const index = pictures.findIndex((c) => c.start <= at && at < c.end);
    if (index !== idx) {
      idx = index;
      frame.querySelector('video,img')?.remove();
      if (idx >= 0) {
        const clip = pictures[idx],
          el = element(clip);
        frame.prepend(el);
        const blur = el.cloneNode(false);
        blur.removeAttribute('id');
        blur.className = 'behind';
        blur.muted = true;
        blur.preload = 'metadata';
        if (clip.kind === 'video') blur.src = media(clip) + '#t=' + (clip.offset + 0.02);
        backdrop?.remove?.();
        $('screen').prepend(blur);
        backdrop = blur;
      }
      for (const [i, b] of Array.from($('strip').children).entries()) b.classList.toggle('active', i === idx);
      if (pictures[idx + 1]) element(pictures[idx + 1]);
    }
    const active = [...sounds, pictures[idx]].filter((c) => c && c.start <= at && c.end > at);
    for (const [c, el] of nodes) if (!active.includes(c) && !el.paused) el.pause?.();
    for (const c of active) {
      if (c.kind === 'still') continue;
      const el = element(c),
        pos = c.offset + (at - c.start) * c.speed;
      if (!playing || Math.abs(el.currentTime - pos) > 0.14) el.currentTime = pos;
      if (playing && el.paused)
        el.play().catch((e) => {
          if (e.name !== 'AbortError') {
            pause();
            notice('播放受限，请重新点播放或打开 Studio。');
          }
        });
    }
    cue = film.cues.findIndex((c) => c.start <= at && at < c.end);
    sub.hidden = cue < 0;
    sub.textContent = film.cues[cue]?.text || '';
    $('stamp').textContent =
      idx < 0 ? '画面空档' : '片段 ' + String(idx + 1).padStart(2, '0') + ' / ' + pictures.length;
    $('clock').textContent = time(t) + ' / ' + time(film.duration);
    slider.value = t;
  }
  function reference(kind = 'clip', more = {}) {
    select(
      { kind, t, indices: idx < 0 ? [] : [idx], ...more },
      time(t) +
        ' · ' +
        (idx < 0 ? '空档' : '片段 ' + (idx + 1)) +
        ({ caption: ' · 字幕', area: ' · 框选', range: ' · 从 ' + time(more.range?.[0] || 0) + ' 起' }[
          kind
        ] || ''),
    );
  }
  function seek(value, publish = true) {
    pause();
    t = Math.min(film.duration, Math.max(value, 0));
    area.hidden = true;
    show();
    if (publish) reference();
  }
  function tick(now) {
    t = Math.min(film.duration, t + (now - last) / 1000);
    last = now;
    show();
    if (t >= film.duration) {
      pause();
      reference();
    } else raf = requestAnimationFrame(tick);
  }
  function toggle() {
    if (playing) {
      pause();
      reference();
      return;
    }
    if (t >= film.duration) t = 0;
    area.hidden = true;
    playing = true;
    last = performance.now();
    $('play').textContent = 'Ⅱ';
    select({ kind: 'project' }, '正在播放，暂停后定位');
    show();
    raf = requestAnimationFrame(tick);
  }
  $('play').onclick = toggle;
  slider.oninput = () => seek(+slider.value, false);
  slider.onchange = () => reference();
  sub.onclick = (e) => {
    e.stopPropagation();
    pause();
    reference('caption', { caption: cue });
  };
  $('range').onclick = () => {
    pause();
    if (from === null) {
      from = t;
      $('range').textContent = '结束选段 · ' + time(t);
      return;
    }
    if (t <= from) return notice('把进度拖到起点之后再结束选段');
    const indices = pictures.flatMap((c, i) => (c.start < t && c.end > from ? [i] : []));
    reference('range', { indices, range: [from, t] });
    from = null;
    $('range').textContent = '设置起点';
  };
  $('box').onclick = () => {
    pause();
    box = !box;
    area.hidden = true;
    $('box').textContent = box ? '拖动画框 · 取消' : '框选画面';
    frame.style.cursor = box ? 'crosshair' : '';
  };
  const point = (e) => {
    const r = frame.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height].map((x) =>
      Math.min(1, Math.max(0, x)),
    );
  };
  frame.onpointerdown = (e) => {
    if (!box || e.target === sub) return;
    origin = point(e);
    frame.setPointerCapture(e.pointerId);
  };
  function rect(e) {
    const [x, y] = origin,
      [u, v] = point(e);
    return [Math.min(x, u), Math.min(y, v), Math.abs(x - u), Math.abs(y - v)];
  }
  frame.onpointermove = (e) => {
    if (!origin) return;
    area.hidden = false;
    rect(e).forEach((v, i) => (area.style[['left', 'top', 'width', 'height'][i]] = v * 100 + '%'));
  };
  frame.onpointerup = (e) => {
    if (!origin) return;
    const a = rect(e);
    origin = null;
    if (a[2] > 0.01 && a[3] > 0.01) reference('area', { area: a });
    box = false;
    $('box').textContent = '框选画面';
    frame.style.cursor = '';
  };
  frame.onpointercancel = () => {
    origin = null;
    area.hidden = true;
  };
  pictures.forEach((c, i) => {
    const b = document.createElement('button'),
      img = document.createElement(c.kind === 'still' ? 'img' : 'video');
    img.muted = true;
    img.preload = 'metadata';
    img.src = media(c) + (c.kind === 'still' ? '' : '#t=' + (c.offset + 0.01));
    b.innerHTML = '<span class="number">' + String(i + 1).padStart(2, '0') + '</span>';
    b.prepend(img);
    b.onclick = () => seek(c.start);
    $('strip').append(b);
  });
  seek(0, false);
  return {
    seek,
    pause,
    get playing() {
      return playing;
    },
  };
}
