// The agent observes the media. These checks compare observations with the plan,
// including movements that cross a cut. They do not infer anatomy from pixels.
const hands = new Map([['left','左手'],['right','右手'],['both','双手'],['none','无手部操作']]);
const cameras = new Map([['left','左手持机'],['right','右手持机'],['mounted','固定或佩戴机位'],['other','他人拍摄']]);
function ensure(ok,message) {
  if (!ok) throw Object.assign(Error(message),{status:400});
}
function field(s,label) {
  ensure(typeof s==='string' && s.trim() && s.length<=400,'请说明'+label+'（最多 400 字）');
  return s.trim();
}

export function observeHandling(h) {
  ensure(h && (hands.has(h.hands)||h.hands==='unclear'),'请先观察参考片中的操作方式，看不清时标记 unclear');
  return {hands:h.hands,contact:field(h.contact,'参考片中接触或支撑的位置'),
    movement:field(h.movement,'参考片中发力和运动的方向'),finish:field(h.finish,'动作结束和衔接情况')};
}

export function planHandling(h) {
  ensure(h && hands.has(h.hands) && hands.has(h.endHands),'请记录本镜起止用手情况，无手操作选 none');
  ensure(cameras.has(h.camera),'请说明谁在拍摄');
  const result={hands:h.hands,endHands:h.endHands,camera:h.camera,
    contact:field(h.contact,'起始握法或支撑方式'),force:field(h.force,'如何施力或保持稳定'),
    finish:field(h.finish,'结束时的握法或支撑状态'),basis:field(h.basis,'本产品采用这种方式的依据')};
  if (h.hands!==h.endHands || h.contact!==h.finish || h.change)
    result.change=field(h.change,'手部或支撑关系如何改变');
  if (['left','right'].includes(h.camera)) {
    ensure(![h.hands,h.endHands].some(hand=>hand==='both'||hand===h.camera),
      '持机的手同时参与了操作，请改用可行的机位');
  }
  return result;
}

export function continuity(previous,current) {
  if (!current?.handling) return '请补充本镜的操作和支撑方式';
  if (!previous?.handling || current.transition) return '';
  const a=previous.handling,b=current.handling;
  if (a.endHands!==b.hands || a.finish!==b.contact)
    return '上一镜结束的握法或支撑与本镜起点不符，请拍出交接或交代转场';
  return '';
}

export function handlingPrompt(h,phase) {
  if (!h) return '';
  const start=[cameras.get(h.camera),hands.get(h.hands),h.contact].join('，');
  return phase==='image' ? start+'。姿势须支持以下受力方式，仅展示起点。'+h.force+'。' :
    start+'。'+[h.force,h.change,'结束时'+hands.get(h.endHands)+'，'+h.finish].filter(Boolean).join('。')+'。';
}

const criteria={contact:'接触或支撑不成立',posture:'姿态或关节不自然',force:'无法按计划施力',continuity:'不能自然衔接下一步'};
export function auditHandling(plan,actual,dynamic,interval) {
  ensure(plan && actual,'请独立核对实际操作，不能用场景审核代替');
  const result={hands:actual.hands,evidence:field(actual.evidence,'实际接触位置、姿态和受力依据')};
  const issues=[];
  let unknown=false;
  function compare(key) {
    ensure(hands.has(actual[key])||actual[key]==='unclear','请核对画面中实际用手情况');
    if (actual[key]==='unclear') unknown=true;
    else if (actual[key]!==plan[key]) issues.push(key==='hands'?'起始用手不符':'结束用手不符');
  }
  compare('hands');
  for (const [key,reason] of Object.entries(criteria)) {
    ensure(['ok','fail','unclear'].includes(actual[key]),'请逐项核对接触、姿态、施力和动作衔接');
    result[key]=actual[key];
    if (actual[key]==='fail') issues.push(reason);
    if (actual[key]==='unclear') unknown=true;
  }
  if (dynamic) {
    compare('endHands');
    result.endHands=actual.endHands;
    result.motion=field(actual.motion,'实际动作经过及结束状态');
    const t=actual.times;
    ensure(Array.isArray(t) && t.length===3 && t.every(Number.isFinite) &&
      interval && interval[0]<=t[0] && t[0]<t[1] && t[1]<t[2] && t[2]<=interval[1],
      '需要当前片段内的起始、动作中和结束三个观察时间');
    result.times=[...t];
  }
  return {result,issues,unknown};
}
