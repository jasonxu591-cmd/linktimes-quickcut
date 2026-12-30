import {directingPrompt} from './director.mjs';
import { checkDesign } from './reference-design.mjs';
// A scoped first-frame trial can run while the queue is paused. Never change
// the approved storyboard, attach a draft to it, or enqueue another shot.
import {blocking,locations,sceneView,reviewScenes,checkStyle} from './scene-review.mjs';
import {inputPolicy,visualDirection} from './shot-inputs.mjs';
import {handlingPrompt} from './handling.mjs';
import {check,confirmed} from './workspace-model.mjs';
import {randomUUID} from 'node:crypto';

function projection(plan,job) {
  const {location,shot,reviews}=job.trial;
  return {assets:plan.assets,shots:[{...shot,frame:job.asset}],
    workspace:{runs:[job],locations:[location],brief:plan.workspace.brief,sceneReviews:reviews}};
}
export function trialView(plan,job) {
  const scene=sceneView(projection(plan,job));
  const image=scene.shots[0].image;
  return {uid:job.uid,run:job.run,asset:job.asset,location:job.trial.location,
    patch:job.patch,base:job.patch && !job.trial.reviews.some(r=>r.verdict==='pass' && r.key===image.key)?job.patch.base:job.asset,retain:image.last?.retain,key:image.key,status:job.state==='complete'?image.status:job.state,
    fix:image.last?.fix,review:image.last,prompt:job.planned};
}
export function inspectTrial(plan,job,input) {
  check(job?.state==='complete' && job.run===input.run && job.uid===input.uid,'请核对当前试帧回执');
  reviewScenes(projection(plan,job),null,[{...input.review,uid:job.uid,stage:'image'}]);
}
export function reserveTrial(plan,row,input,previous) {
  check(confirmed(plan,'script') && !confirmed(plan,'frames') && !plan.shots[0].locked &&
    row.uid===input.uid && row.key===input.key && row.phase==='image','请核对已确认的首镜和当前版本');
  const prior=previous && trialView(plan,previous);
  check(!prior || ['fail','failed','detached'].includes(prior.status),'先审核当前试帧，已通过的试帧无需重提');
  check(!prior?.patch && !prior?.retain?.length,'已有可保留区域，请基于原画局部修订，不可整图重抽');
  const [location]=locations([input.location],true,plan.assets);
  const b=blocking({...input.blocking,location:0},[location],plan.assets);
  const shot={uid:row.uid,seconds:plan.shots[0].seconds,blocking:b,cue:b.start,purpose:location.trigger};
  const inputs=inputPolicy(plan,row,b.study||location.study,input.refs);
  check(typeof input.prompt==='string' && input.prompt.trim() && input.prompt.length<=8000,'请填写试帧提示词');
  const planned=[directingPrompt(plan,plan.shots[0]),visualDirection(inputs.style),location.place,location.layout,location.light,location.camera,location.product,location.person,location.trigger,
    handlingPrompt(b.handling,'image'),b.start,input.prompt,prior?.fix].filter(Boolean).join('。');
  checkDesign(inputs.style,planned);
  checkStyle(location,planned);
  plan.workspace.runs.push({uid:row.uid,key:row.key,run:randomUUID(),phase:'image',state:'reserved',
    at:Date.now(),inputs,planned,fix:prior?.fix,trial:{shot,location,reviews:[]}});
}
