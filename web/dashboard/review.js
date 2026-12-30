const $=id=>document.getElementById(id),v=$('film'),id=new URLSearchParams(location.search).get('id');
$('back').href='/workspace?'+new URLSearchParams({id,page:'preview'});
let info,active=false;
const notes=[],buttons=[];
const say=s=>$('message').textContent=s;
async function send(action,body={}){
  const res=await fetch('/api/batches',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id,key:info?.key,...body})});
  const data=await res.json();
  if(!res.ok)throw Error(data.error);
  return data;
}
function run(fn){return async e=>{try{await fn(e)}catch(err){say(err.message)}}}
async function play(index){
  if(active){v.pause();return}
  active=true;
  try{
    const start=index<0?0:Math.max(0,info.cuts[index]-.65);
    v.currentTime=start;
    const audible=()=>!v.muted&&v.volume>0;
    let result=await send('heartbeat',{index,time:start,begin:true,audible:audible()});
    await v.play();
    say('播放中，再次点击可中止。请保持本页可见。');
    for(;;){
      await new Promise(resolve=>setTimeout(resolve,160));
      if(document.hidden||v.seeking||v.playbackRate!==1||(v.paused&&!v.ended))throw Error('播放中断，请重新审听本段');
      $('clock').textContent=v.currentTime.toFixed(1)+' / '+info.duration.toFixed(1)+' 秒';
      const time=v.currentTime;
      result=await send('heartbeat',{index,time,audible:audible()});
      if(time>=result.end-.06&&result.done.includes(index))break;
      if(v.ended)throw Error('时长不符，请重新扫描');
    }
    (index<0?$('watch'):buttons[index]).textContent=index<0?'✓ 已播完 · 再次审听':'✓ '+info.cuts[index]+' 秒 · 再次回放';
    say('回放完成，请记录观察。');
  }finally{v.pause();active=false}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)v.pause()});
await run(async()=>{
  info=await send('inspect');
  $('title').textContent=id;
  v.src='/api/delivery-video?'+new URLSearchParams({project:id,file:info.file,v:info.key});
  document.querySelector('article').hidden=false;
  $('silence').hidden=!info.quiet;
  $('scan').textContent=['本版音量与静音区间',...info.levels,'导出报告（辅助核对）',JSON.stringify(info.summary||'暂无响度记录'),JSON.stringify(info.findings||'暂无逐帧报告'),...(info.warnings||[])].join('\n');
  $('watch').onclick=run(()=>play(-1));
  const old=info.verdict;
  for(const k of ['picture','sound','fix'])$(k).value=old?.[k]||'';
  info.cuts.forEach((time,i)=>{
    const button=document.createElement('button'),note=document.createElement('textarea');
    button.textContent='回放 '+time+' 秒前后';button.onclick=run(()=>play(i));
    note.placeholder='动作承接、跳帧、切音、字幕断句';note.value=old?.cuts?.[i]?.note||'';
    buttons.push(button);notes.push(note);$('cuts').append(button,note);
  });
  if(!notes.length)$('cuts').textContent='单段，无内部剪点';
  for(const index of info.completed||[]){
    const button=index===-1?$('watch'):buttons[index];
    if(button)button.textContent='✓ 已完成 · '+button.textContent;
  }
  const history=info.history.filter(h=>h.kind==='feedback');
  if(history.length)$('scan').textContent+='\n历次投放记录\n'+history.map(h=>[new Date(h.at).toLocaleString(),h.days+' 天',h.views+' 曝光',h.clicks+' 点击',h.orders+' 订单'].join(' · ')).join('\n');
  $('results').hidden=old?.status!=='pass';
  say(old?.status==='pass'?'当前版本审听已通过':old?'待修正 · '+old.fix:'待审听 · 请打开设备声音并从头播放');
  for(const status of ['pass','fail'])$(status).onclick=run(async()=>{
    if(active)return say('请先结束回放');
    const decision=await send('verdict',{status,picture:$('picture').value,sound:$('sound').value,fix:$('fix').value,silent:$('silent').checked,played:true,
      cuts:info.cuts.map((time,i)=>({time,note:notes[i].value,replayed:true}))});
    $('results').hidden=status!=='pass';
    say(status==='pass'?'本版通过，已记录审听结果':'已退回，修正后请重新核对成片');
    if(decision.visual)say('本版审听通过，批次视觉审核'+(decision.visual.pass?'通过':'有待处理项，请进入批次复核'));
  });
  const form=$('results');
  for(const x of form.elements)if(info.feedback&&x.name)x.value=info.feedback[x.name];
  form.onsubmit=run(async e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(form));
    for(const k of ['views','clicks','orders','days'])data[k]=Number(data[k]);
    for(const k of ['starts','held','completed'])if(data[k]==='')delete data[k];else data[k]=Number(data[k]);
    const groups=await send('feedback',data);
    $('summary').textContent=groups.find(g=>g.ranked.some(r=>r.key===info.key)).hypothesis;
    say('投放反馈已保存');
  });
})();
