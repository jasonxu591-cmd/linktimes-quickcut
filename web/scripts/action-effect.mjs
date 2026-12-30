// The reviewer observes the same target across the three handling timestamps.
function check(ok,message) {
  if(!ok) throw Object.assign(Error(message),{status:400});
}
function evidence(input) {
  const result={};
  for(const [key,label] of Object.entries({before:'动作前',during:'动作中',after:'动作后',limit:'作用边界或对照区域'})){
    const v=input?.[key];
    check(typeof v==='string' && v.trim().length>=2 && v.length<=300,'请说明'+label+'的可见状态');
    result[key]=v.trim();
  }
  return result;
}
export function planEffect(input) {
  check(['change','stable'].includes(input?.expected),'请设计动作效果，说明预期变化或保持稳定的依据');
  const e=evidence(input);
  check(input.expected!=='change'||e.before!==e.after,'预期变化需要不同的前后状态');
  check(typeof input.basis==='string' && input.basis.trim().length>=2 && input.basis.length<=300,'请说明动作如何产生效果');
  const style=input.style??'natural';
  check(['natural','emphasized'].includes(style),'请核对效果强度');
  return {...e,expected:input.expected,basis:input.basis.trim(),style};
}
export function effectPrompt(e,initial=false) {
  if(!e)return '';
  const start='同一观察点，起初'+e.before+'。';
  if(initial)return start+'保留对照区域，不提前展示结果。';
  return start+'依据'+e.basis+'，过程为'+e.during+'，最后'+e.after+'。作用边界为'+e.limit+'。'+
    (e.style==='emphasized'?'可强化产品效果的视觉反差，':'按日常程度表现，')+'变化必须符合动作的时机、范围和方向，不削弱对照物的正常效果。';
}
export function auditEffect(plan,actual) {
  const issues=[];
  if(!actual)return {unknown:true,issues};
  const result=evidence(actual);
  let unknown=false;
  for(const [key,allowed,label] of [
    ['outcome',['change','stable','opposite'],'结果方向'],
    ['timing',['ok','fail'],'变化时机'],
    ['scope',['ok','fail'],'作用范围'],
    ['mechanism',['ok','fail'],'作用方式'],
    ['strength',['natural','emphasized','impossible'],'效果强度']
  ]){
    const v=actual[key]??'unclear';
    check(allowed.includes(v)||v==='unclear','请核对'+label);
    result[key]=v;
    if(v==='unclear'){unknown=true;continue}
    if(v==='fail'||v==='impossible'||(key==='outcome'&&v!==plan.expected)||
       (key==='strength'&&v==='emphasized'&&plan.style!=='emphasized'))issues.push(label+'不符');
  }
  if(result.outcome==='change'&&result.before===result.after)issues.push('前后证据没有变化');
  return {result,unknown,issues};
}
