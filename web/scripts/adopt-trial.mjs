import {change,check,confirmed,signatures,usable} from './workspace-model.mjs';
import {locations,reviewScenes,sceneView} from './scene-review.mjs';

// Work on a private draft. A rejected link must not partially rewrite a project.
export function adoptTrial(plan,view,input) {
  const t=view?.trial;
  check(view?.paused && !view.live && view.phase==='image' && confirmed(plan,'script'),'请暂停制作并核对当前已确认分镜');
  check(t?.status==='pass' && input.uid===t.uid && input.run===t.run && input.key===t.key,'只能接入当前已通过审核的试帧');
  const candidate=structuredClone(plan),w=candidate.workspace;
  const job=w.runs.find(j=>j.run===t.run);
  const first=candidate.shots[0],image=candidate.assets.find(a=>a.id===t.asset);
  check(first.uid===t.uid && !first.asset && !first.locked && job.state==='complete' &&
    image?.kind==='image' && usable(image) && !image.instructionsOnly && !image.pendingRun,'首镜已锁定、已使用视频或试帧不可用');
  check(!candidate.shots.some(s=>s.locked),'请先核对锁定镜头');
  const changes=input.shots??[];
  check(Array.isArray(changes) && changes.length<=candidate.shots.length &&
    new Set(changes.map(s=>s.uid)).size===changes.length &&
    changes.every(s=>candidate.shots.some(x=>x.uid===s.uid) &&
      Object.keys(s).every(k=>['uid','blocking','cue','lens','cut','purpose','sound'].includes(k)) &&
      Object.entries(s).every(([k,v])=>k==='blocking'||(typeof v==='string'&&v.trim()&&v.length<=1000))),
    '请按原镜头标识提交动作衔接，保留时长、字幕和原素材');
  const [scene]=locations([job.trial.location],true,candidate.assets);
  const location=first.blocking.location;
  const source={run:t.run,key:t.key,asset:t.asset,location,scene,idea:w.selected,ideaKey:w.approvals?.idea};
  const trial=job.trial.shot;
  const shots=candidate.shots.map((s,i)=>{
    const patch=changes.find(x=>x.uid===s.uid);
    if(i) {
      if (s.asset || s.frame || s.keyframes?.length) check(!patch,'已有画面的后续镜头需要单独复核');
      return {...s,...patch};
    }
    const b={...trial.blocking,location};
    // The frame determines the opening pose. Only the motion after it can change.
    const next=patch?.blocking||b;
    check(next.start===b.start && next.location===location && ['hands','contact','camera'].every(k=>next.handling?.[k]===b.handling[k]),
      '首镜起始画面、接触方式和机位必须与试帧相符');
    const frames=[{id:t.asset},...(s.keyframes||[]).filter(f=>f.id!==t.asset)];
    return {...s,blocking:b,cue:trial.cue,purpose:trial.purpose,lens:scene.camera,
      ...patch,frame:t.asset,keyframes:frames};
  });
  check(typeof input.recheck==='string' && input.recheck.trim() && input.recheck.length<=500,'请记录对照首帧与下一镜的衔接复核');
  change(candidate,{action:'draft',shots},{},{uid:t.uid,source});
  const state=sceneView(candidate).shots[0];
  check(state.asset===t.asset && !state.issue && state.image.status!=='waiting','正式分镜无法使用当前试帧');
  reviewScenes(candidate,null,[{...t.review,key:state.image.key,problems:[],recheck:input.recheck}]);
  check(sceneView(candidate).shots[0].image.status==='pass','正式分镜复核未通过');
  const entry=w.sceneReviews.at(-1);
  entry.inherited={run:t.run,key:t.key,at:t.review.at,recheck:input.recheck};
  const stage='首镜已沿用通过的试帧 · 分镜衔接待确认 · 后续暂停';
  Object.assign(w.log.at(-1),{action:'adoptTrial',stage,uid:t.uid,run:t.run});
  check(signatures(candidate).idea===signatures(plan).idea,'创意已变动');
  Object.assign(plan,candidate);
  return stage;
}
