// Shared by project creation and the in-browser editor.
export function splitScript(script) {
  const lines = [];
  for (const phrase of script.match(/[^。！？!?；;\n]+[。！？!?；;]*|[。！？!?；;]+/gu) || []) {
    let chars = Array.from(phrase.trim());
    while (chars.length) {
      let n = 24;
      if (chars.length > n) {
        const breakAt = chars.slice(0,n).findLastIndex(c => /[，、,：: ]/u.test(c));
        if (breakAt >= 7) n = breakAt + 1;
        else if (chars.length < 31) n = Math.ceil(chars.length / 2);
      }
      const text = chars.splice(0,n).join('').trim();
      if (text) lines.push({text, seconds: Math.max(2, Math.round(Array.from(text).length * 2.5) / 10),
        asset: '', cue: '', offset: 0, locked: false});
    }
  }
  return lines;
}

const concepts = [
  '日出 朝阳 晨光 清晨 sunrise dawn', '日落 黄昏 夕阳 晚霞 sunset dusk',
  '露营 帐篷 camping tent', '夜晚 夜景 夜间 星空 night darkness',
  '照明 灯光 露营灯 手电 lamp lantern flashlight lighting',
  '海洋 海边 大海 沙滩 海浪 beach ocean sea coast', '森林 树木 绿植 forest tree plant',
  '山峰 山景 登山 mountain hill', '天空 蓝天 白云 sky cloud',
  '户外 outdoor nature', '城市 街道 建筑 street city building',
  '汽车 开车 驾驶 car vehicle automobile', '美食 餐点 食物 food meal',
  '咖啡 coffee espresso', '宠物 小狗 狗狗 dog puppy', '猫咪 小猫 cat kitten',
  '人物 人像 人物特写 person portrait people', '手机 smartphone phone',
  '细节 特写 closeup macro', '便携 收纳 背包 backpack bag', '电池 续航 充电 battery charger',
  '开箱 拆箱 包装 unboxing package', '花朵 鲜花 flower floral', '运动 跑步 sport running'
].map(group => group.split(' '));

function tokens(input) {
  const words = new Set();
  const parts = input.toLowerCase().match(/[\p{Script=Han}]+|[a-z]+|\d+/gu) || [];
  for (const part of parts) {
    if (/\p{Script=Han}/u.test(part)) {
      for (let i=1; i<part.length; i++) words.add(part.slice(i-1,i+1));
    } else if (part.length > 1) words.add(part);
  }
  concepts.forEach((group,i) => {
    if (group.some(term => parts.some(p => /^[a-z]/.test(term) ? p === term : p.includes(term)))) words.add('#'+i);
  });
  return words;
}

export function matchShots(shots, assets, landscape) {
  const used = new Map();
  const count = id => used.set(id,(used.get(id)||0)+1);
  for (const s of shots) if (s.locked) count(s.asset);
  const pool = assets.filter(a => a.kind !== 'audio' && (!a.role||['可剪素材','实拍'].includes(a.role))).map(a => ({
    ...a, words: tokens(a.name.replace(/\.[^.]+$/,'')), manual:tokens(a.tags || ''), visual:tokens(a.labels || '')
  }));
  for (const s of shots) {
    if (s.locked) continue;
    const words = tokens(s.text), cues = tokens(s.cue);
    let best = 0, choice = '';
    for (const a of pool) {
      if (a.kind === 'video' && a.duration + .001 < s.seconds) continue;
      // A user tag is stronger evidence than a classifier guess from one frame.
      function overlap(terms) {
        let score = 0;
        for (const word of terms) score += cues.has(word) ? 5 : words.has(word) ? 2 : 0;
        return score;
      }
      const hits = overlap(a.manual)*4 + overlap(a.words)*2 + Math.min(2,overlap(a.visual)/2);
      if (!hits) continue;
      const score = (hits + ((a.width > a.height) === landscape ? .5 : 0)) / (1+(used.get(a.id)||0)*.45);
      if (score > best) { best = score; choice = a.id; }
    }
    if (choice) { s.asset = choice; s.offset = 0; }
    if (s.asset) count(s.asset);
  }
}
