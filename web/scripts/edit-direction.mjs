import {alignmentKey} from './production-flow.mjs';
function requireEdit(value,message){
  if(!value)throw Object.assign(Error(message),{status:400});
}
const round=n=>Math.round(n*1000)/1000;
function bounded(n,low,high){
  requireEdit(Number.isFinite(n)&&n>=low&&n<=high,'剪辑参数超出范围 '+low+'–'+high);
  return n;
}
const clean=v=>typeof v==='string'&&v.length<=500&&!/[\r\n\0]|-->/.test(v);
const norm=v=>v.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]/gu,'');

export function direction(plan,script){
  const spoken=['native','voice'].includes(script?.audio);
  const rows=plan.shots.map((s,i)=>{
    const part=s.editing||{},b=s.beat;
    const line=part.line??(spoken&&plan.shots.length===1&&s.speaker?script.line:'')??'';
    requireEdit(clean(line)&&clean(part.anchor??''),'请核对台词和动作节点');
    const anchor=part.anchor||s.blocking?.action||b?.evidence||s.cue||s.purpose;
    if(part.anchor)requireEdit(clean(part.anchor),'请核对声音对应动作');
    const cue=part.cue??(line?[0,round(s.seconds-(b?.role==='result'?Math.min(.45,s.seconds*.2):0))]:undefined);
    if(cue!==undefined){
      requireEdit(Array.isArray(cue)&&cue.length===2&&cue.every(Number.isFinite)&&cue[0]>=0&&
        cue[1]-cue[0]>=.1&&cue[1]<=s.seconds+.001,'第 '+(i+1)+' 镜时间点越界，请按实际语句重排');
    }
    if(line)requireEdit(s.speaker&&s.sound&&anchor&&cue,'有口播的镜头需绑定说话人、声音和动作');
    const tune=part.grade||{};
    const grade={brightness:bounded(tune.brightness??0,-.12,.12),contrast:bounded(tune.contrast??1,.85,1.15),
      saturation:bounded(tune.saturation??1,.7,1.3)};
    const focus=part.focus;
    if(focus){
      const size=bounded(focus.size,.6,1);
      bounded(focus.left,0,1-size+.00001);bounded(focus.top,0,1-size+.00001);
    }
    const fx=part.fx;
    if(fx){
      const a=plan.assets.find(a=>a.id===fx.id&&a.kind==='audio'&&a.role==='音效');
      requireEdit(a,'音效必须来自项目音效素材');
      bounded(fx.at,0,s.seconds-.05);
      bounded(fx.seconds,.05,Math.min(s.seconds-fx.at,a.duration));
      bounded(fx.gain??.25,0,1);
    }
    if(part.callout){
      requireEdit(clean(part.callout.text)&&part.callout.text.trim()&&part.callout.text.length<=50,'请提供简短且有依据的引导语');
      requireEdit(['top','middle','lower'].includes(part.callout.position),'请确认引导语位置');
      requireEdit(!b?.demoProof,'证明镜头请勿叠加营销引导');
    }
    const gain=bounded(part.gain??(line&&script?.audio==='voice' ? .22 : 1),0,1);
    const cut=part.cut||b?.direction?.cut||'动作完成后切';
    requireEdit(clean(cut),'请核对剪点');
    const rate=line?(line.match(/[\u3400-\u9fff]/g)?.length||line.split(/\s+/).length)/(cue[1]-cue[0]):0;
    return {line,anchor,cue,cut,grade,focus,fx,gain,callout:part.callout,measuredVoice:part.measuredVoice,
      warning:rate>(/[\u3400-\u9fff]/.test(line)?6:3.8)?'口播偏密，缩短台词或延长动作区间':undefined};
  });
  if(spoken&&rows.some(r=>r.line)){
    requireEdit(norm(rows.map(r=>r.line).join(''))===norm(script.line||''),'分镜台词有漏句、增词或顺序变化');
  }
  return rows;
}

export function setDirection(plan,script,input){
  if(!script&&input.mix===undefined&&!plan.shots.some(s=>s.editing))return;
  const rows=direction(plan,script);
  if(script?.audio==='voice'||script?.audio==='native'){
    requireEdit(rows.some(r=>r.line),'请将口播按句拆到对应镜头 editing.line，留白镜头不填台词');
  }
  rows.forEach((r,i)=>{
    const s=plan.shots[i];
    s.editing=r;
    if(r.line&&!s.text)s.text=r.line;
  });
  if(input.mix!==undefined){
    const m=input.mix;
    if(m===null)delete plan.mix;
    else{
      const music=plan.assets.find(a=>a.id===m.id&&a.kind==='audio'&&a.role==='音乐');
      const total=rows.reduce((n,_,i)=>n+plan.shots[i].seconds,0);
      requireEdit(music&&music.duration+.001>=total,'请选择足够时长的项目音乐');
      plan.mix={id:m.id,offset:bounded(m.offset??0,0,music.duration-total+.001),gain:bounded(m.gain??.08,0,.5)};
    }
  }
}

export function gradeFilter(g){
  if(!g||!g.brightness&&g.contrast===1&&g.saturation===1)return [];
  return ['eq=brightness='+bounded(g.brightness,-.12,.12)+':contrast='+bounded(g.contrast,.85,1.15)+':saturation='+bounded(g.saturation,.7,1.3)];
}

// Anchors are measured on the supplied final recording, never estimated from character count.
export function alignVoice(plan,input){
  const a=plan.assets.find(a=>a.id===input.voice&&a.role==='配音'&&a.kind==='audio');
  requireEdit(a&&Array.isArray(input.events)&&input.events.length===plan.shots.length,'需逐镜提供实测剪点和配音');
  let start=0;
  const shots=plan.shots.map((s,i)=>{
    const e=input.events[i];
    requireEdit(e.uid===s.uid&&s.editing&&!s.locked,'分镜顺序已变、未联合设计或已锁定');
    const end=bounded(e.end,start+.1,a.duration+.001),seconds=round(end-start);
    const cue=e.range;
    if(s.editing.line)requireEdit(Array.isArray(cue)&&cue.length===2&&e.line===s.editing.line,'实测台词必须对应当前分镜');
    if(cue)requireEdit(Array.isArray(cue)&&cue.length===2&&cue.every(Number.isFinite)&&cue[0]>=start-.001&&cue[1]<=end+.001&&cue[1]>cue[0],'实际语句不能越过剪点');
    const asset=plan.assets.find(a=>a.id===s.asset);
    if(asset?.kind==='video')requireEdit(s.offset+seconds<=Math.min(asset.duration,s.beat?.range?.[1]??Infinity)+.001,'调整后超过原素材有效区间');
    const prev=plan.shots[i-1],nextShot=plan.shots[i+1];
    if((s.asset&&(prev?.asset===s.asset||nextShot?.asset===s.asset))||s.beat?.source||s.reuseUid||plan.shots.some(t=>t.reuseUid===s.uid||t.beat?.source===s.uid))
      requireEdit(Math.abs(seconds-s.seconds)<.001,'连续取段需整体重排，不能单独拉伸');
    const next={...s,seconds,editing:{...s.editing,measuredVoice:a.id,cue:cue?.map(t=>round(t-start))}};
    start=end;
    return next;
  });
  requireEdit(Math.abs(start-a.duration)<.01,'最后剪点须对齐配音结束');
  plan.shots=shots;
  plan.voice=a.id;
  plan.voiceAlignment=alignmentKey(plan);
}

export function compileEdit(plan,script){
  const rows=direction(plan,script);
  let end=0;
  const cuts=rows.map((r,i)=>{
    const shot=plan.shots[i],start=end;
    if(r.measuredVoice)requireEdit(plan.voice===r.measuredVoice,'配音已更换，需重新核对实测时间点');
    end=round(start+shot.seconds);
    if(shot.beat?.requiresReal){
      const a=plan.assets.find(a=>a.id===shot.asset);
      requireEdit(a?.role==='实拍'&&!a.generated&&!plan.workspace.runs?.some(t=>t.asset===a.id),'实测证明素材已变更');
    }
    if(r.line&&script?.audio==='native')
      requireEdit(shot.originalSound&&plan.assets.some(a=>a.id===shot.asset&&a.hasAudio),'原声口播镜头缺少实际原声');
    return {...r,start,end,subStart:round(start+(r.cue?.[0]??0)),subEnd:r.cue?round(start+r.cue[1]):end,
      filters:gradeFilter(r.grade)};
  });
  if(plan.mix){
    const m=plan.mix,a=plan.assets.find(a=>a.id===m.id&&a.kind==='audio'&&a.role==='音乐');
    requireEdit(a&&bounded(m.offset,0,a.duration)+end<=a.duration+.001,'音乐选段已不足');
    bounded(m.gain,0,.5);
  }
  return cuts;
}
