// Inputs describe observable evidence, not categories or names of goods.
const views = {
  fit: '顺着接合面近拍，露出两侧边界，先看清对位再接触',
  process: '侧前方拍完整运动路径，保留作用点和未处理区域',
  contrast: '锁定同一尺度、机位和光线，让变化前后可以直接对照',
  experience: '使用者视角拍真实任务，以可观察行为呈现体验，不虚构感受',
  detail: '斜侧近拍结构与手的相对位置，突出与用途有关的细节'
};
function check(ok,message) {
  if (!ok) throw Object.assign(Error(message),{status:400});
}
function describe(value) {
  check(typeof value==='string' && value.trim().length>=2 && value.length<=240,'请写明可观察的卖点证据及依据');
  return value.trim();
}
export function sellingProfile(value) {
  check(Object.hasOwn(views,value?.mode),'请按能看见的证据选择拍法');
  const result={mode:value.mode,focus:describe(value.focus),risk:describe(value.risk)};
  if(value.secondary)result.secondary={benefit:describe(value.secondary.benefit),basis:describe(value.secondary.basis)};
  return result;
}

export function directBeat(need,b,beat,previous) {
  const profile=need.presentation;
  const role=beat.role;
  const mode=role==='pain'||role==='result'?'contrast':role==='cta'?'experience':
    role==='detail'?'detail':previous?.beat?.role==='action' && profile?.mode==='fit'?'process':
      profile?.mode || (beat.effect?.expected==='stable'?'experience':previous?.beat?.role==='detail'?'fit':'process');
  const focus=role==='pain'?need.obstacle:role==='result'?need.proof:role==='cta'?beat.evidence:
    profile?.focus||beat.evidence;
  const shot=role==='pain'?'给困难一个清楚的近景，保留普通方法的正常效果':
    role==='result'?'手移开后停留，让观众看清结果和局限':
    role==='cta'?'保留使用后的可见收益，不用购买提示盖住证据':views[mode];
  const risk=profile?.risk||'手或字幕不要挡住关键区域';
  return {mode,focus,shot,risk,cut:'看清「'+beat.evidence+'」再切，删去无新信息的等待'};
}
export function framing(beat,still=false) {
  const d=beat?.direction;
  if(!d)return '';
  return [d.shot,'观察重点为'+d.focus,d.risk,still?'为完整动作留足空间，起始画面不预演结束状态':d.cut].join('。')+'。';
}

// Only redistribute time when planning a fresh, unconstrained draft. Preserve total duration.
export function paceDraft(shots,plan) {
  if(plan.voice || shots.some(s=>s.editing?.cue||s.asset||s.locked||s.frame||s.keyframes?.length||s.originalSound||s.beat?.candidates?.length))return;
  const proof=shots.find(s=>s.beat?.role==='result');
  if(!proof)return;
  for(const s of shots){
    if(!['cta','detail','pain'].includes(s.beat?.role)||proof.seconds>=1.5)continue;
    const spare=s.seconds-({cta:1.5,detail:2,pain:2.5}[s.beat.role]);
    const give=Math.floor(Math.min(spare,1.5-proof.seconds)*1000)/1000;
    if(give>0){
      s.seconds=+(s.seconds-give).toFixed(3);
      proof.seconds=+(proof.seconds+give).toFixed(3);
    }
  }
}

export function storyNotes(plan) {
  const shots=plan.shots,roles=shots.map(s=>s.beat?.role);
  if(!roles.some(Boolean))return [];
  const notes=[];
  if(!['pain','result'].includes(roles[0]))notes.push('开场未直接展示需求或结果，核对第一眼能否看懂用途');
  if(!roles.includes('result'))notes.push('没有独立结果镜头，请核对动作结束时能否看清收益');

  for(const [i,s] of shots.entries()){
    if(!s.beat)continue;
    const d=s.beat.direction;
    if(s.beat.role==='result'&&s.seconds<1)notes.push('镜头 '+(i+1)+' 的结果展示不足一秒');
    if(i && s.beat.role==='action' && d?.mode==='fit' && shots[i-1].lens===s.lens)
      notes.push('镜头 '+(i+1)+' 要核对接合点，必要时补正面近景');
    if(s.text && Array.from(s.text).length/s.seconds>20)notes.push('镜头 '+(i+1)+' 字幕过密，按实际语言复核阅读时间');

  }
  const need=plan.workspace.ideas?.[plan.workspace.selected]?.need||plan.workspace.need;
  if(need?.presentation?.secondary)notes.push('次要卖点需验证并决定取舍：'+need.presentation.secondary.benefit);
  return notes;
}

export function activeRules(workspace, ideaKey) {
  return (workspace.craft||[]).filter(r=>r.skill && (r.candidateId ? r.round===workspace.selectionRound && r.candidateId===workspace.ideas?.[workspace.selected]?.candidateId : !r.idea||r.idea===ideaKey));
}
