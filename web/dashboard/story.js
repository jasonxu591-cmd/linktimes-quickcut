import { matchShots } from './story-model.js';
const $ = id=>document.getElementById(id);
const params = new URLSearchParams(location.search);
const id = params.get('id');
const projectQuery = new URLSearchParams({id, version: params.get('version') || ''});
document.querySelector('header a').href='/workspace?'+projectQuery+'&page=shots';
document.querySelector('header a').textContent='‹ 创作空间';
const api = '/api/story?'+projectQuery;
let plan, dirty=false, dragged;
const asset = key=>plan.assets.find(a=>a.id===key);
const total = ()=>plan.shots.reduce((n,s)=>n+s.seconds,0);
function status(message,error=false) {
  $('status').textContent=message;
  $('status').className=error?'error':'';
}
function summary() {
  const missing = plan.shots.filter(s=>!s.asset).length;
  const review = plan.agent?.choices?.filter(c=>c.asset===null && plan.shots[c.shot-1].asset).length || 0;
  $('summary').textContent=plan.shots.length+' 镜 · '+total().toFixed(2)+' 秒 · '+([missing && missing+' 镜待补充',review && review+' 镜待核对'].filter(Boolean).join(' · ') || '画面已配齐');
}
function changed() {
  if (plan.agent?.state==='done') {
    delete plan.agent;
    document.querySelectorAll('.reason').forEach(node=>node.remove());
  }
  dirty=true;
  summary();
  status('尚未保存');
}
window.addEventListener('beforeunload',event=>{
  if (dirty) { event.preventDefault(); event.returnValue=true; }
});
async function request(action='',body,extra='') {
  const response=await fetch(api+(action?'&action='+action+'&revision='+plan.revision+extra:''),
    action?{method:'POST',body,headers:action==='save'?{'Content-Type':'application/json'}:{}}:{});
  const data=await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}
let working=false;
function syncControls() {
  const pending=plan?.agent?.state==='pending';
  $('pending').hidden=!pending;
  $('cancel').disabled=working;
  document.querySelector('main').inert=working||pending||!plan;
  $('save').disabled=$('build').disabled=working||pending||!plan;
}
async function busy(work) {
  working=true;
  $('cancel').disabled=true;
  document.querySelector('main').inert=true;
  $('save').disabled=$('build').disabled=true;
  try { await work(); }
  catch(e) { status(e.message,true); }
  finally {
    working=false;
    syncControls();
  }
}
async function save() {
  if (dirty) {
    const {shots,voice,landscape,assets}=plan;
    const tags=Object.fromEntries(assets.map(a=>[a.id,a.tags]));
    const result=await request('save',JSON.stringify({shots,voice,landscape,tags}));
    plan.revision=result.revision;
    plan.shots.forEach((s,i)=>s.uid=result.shots[i].uid);
    dirty=false;
  }
  status('分镜已保存');
}
function preview(a, offset=0, seconds) {
  const node=document.createElement(a.kind==='image'?'img':a.kind);
  node.src=api+'&action=media&file='+encodeURIComponent(a.id)+(a.kind==='video'&&seconds?'#t='+offset+','+(offset+seconds):'');
  node.alt=a.name;
  node.controls=true;
  node.preload='metadata';
  node.loading='lazy';
  node.muted=a.kind==='video';
  if (seconds && a.kind==='video') node.ontimeupdate=()=>{
    if (node.currentTime>=offset+seconds) {node.pause();node.currentTime=offset;}
  };
  return node;
}
function showAssets() {
  $('assets').replaceChildren();
  $('voice').replaceChildren(new Option('静音预览 · 仅字幕',''));
  for (const a of plan.assets) {
    const card=document.createElement('figure');
    const label=document.createElement('b');
    label.textContent=a.name+(a.duration?' · '+a.duration.toFixed(2)+' 秒':'');
    card.append(preview(a),label);
    if (a.kind==='audio') $('voice').add(new Option(label.textContent,a.id));
    else {
      const info=document.createElement('small');
      info.textContent=a.width+' × '+a.height+' · '+(a.labels || '按文件名和标签匹配');
      const tags=document.createElement('input');
      tags.placeholder='添加标签，如 夜晚、营地';
      tags.maxLength=300;
      tags.value=a.tags;
      tags.oninput=()=>{a.tags=tags.value;changed();};
      card.append(info,tags);
    }
    $('assets').append(card);
  }
  $('aspect').value=plan.landscape?'landscape':'portrait';
  $('voice').value=plan.voice;
  $('align').disabled=!plan.voice;
}
function move(i,j) {
  if (i===j || !Number.isInteger(i) || j<0 || j>=plan.shots.length) return;
  plan.shots.splice(j,0,plan.shots.splice(i,1)[0]);
  changed(); render();
}
function render() {
  const root=$('shots');
  root.replaceChildren();
  let start=0;
  plan.shots.forEach((s,i)=>{
    const row=document.createElement('article');row.dataset.index=i;row.onclick=e=>{if(!e.target.closest('button,input,select,textarea'))referenceShot(i);};
    row.innerHTML=`<div class="rail" draggable="true"><b></b><small></small>
      <button aria-label="上移">↑</button><button aria-label="下移">↓</button></div>
      <div class="frame"><div class="picture"></div><select aria-label="画面素材"></select></div>
      <div class="copy"><textarea rows="2" maxlength="500" aria-label="镜头文案" placeholder="输入镜头文案"></textarea>
      <input maxlength="150" aria-label="画面提示" placeholder="画面提示，例如 海边日落、产品特写">
      <div class="controls"><label>时长 <input type="number" min=".1" max="600" step=".01"> 秒</label>
      <label>入点 <input type="number" min="0" step=".01"> 秒</label>
      <div class="actions"><label><input type="checkbox">锁定画面</label>
      <button>插入</button><button>删除</button></div></div><div class="warning"></div></div>`;
    const [up,down,insert,remove]=row.querySelectorAll('button');
    const [cue,duration,offset,lock]=row.querySelectorAll('input');
    const text=row.querySelector('textarea'), select=row.querySelector('select');
    row.querySelector('b').textContent=String(i+1).padStart(2,'0');
    row.querySelector('small').textContent=start.toFixed(1)+'s';
    start+=s.seconds;
    row.querySelector('.rail').ondragstart=event=>{dragged=i;event.dataTransfer.setData('text/plain',String(i));};
    row.ondragend=()=>{dragged=undefined;};
    row.ondragover=event=>event.preventDefault();
    row.ondrop=event=>{event.preventDefault();move(dragged,i);dragged=undefined;};
    up.disabled=i===0; down.disabled=i===plan.shots.length-1;
    up.onclick=()=>move(i,i-1);down.onclick=()=>move(i,i+1);
    insert.onclick=()=>add(i+1);
    remove.disabled=plan.shots.length===1;
    remove.onclick=()=>{if (!s.text || confirm('删除第 '+(i+1)+' 镜？')) {plan.shots.splice(i,1);changed();render();}};
    select.add(new Option('选择画面',''));
    for (const a of plan.assets) if (a.kind!=='audio'&&(!a.role||['可剪素材','实拍'].includes(a.role))) select.add(new Option(a.name,a.id));
    select.value=s.asset;
    select.disabled=s.locked;
    lock.checked=s.locked;
    lock.disabled=!s.asset;
    lock.onchange=()=>{s.locked=lock.checked;changed();render();};
    select.onchange=()=>{s.asset=select.value;s.offset=0;changed();render();};
    for (const [node,key] of [[text,'text'],[cue,'cue'],[duration,'seconds'],[offset,'offset']]) {
      node.value=s[key];
      node.oninput=()=>{s[key]=node.type==='number'?node.valueAsNumber:node.value;changed();};
    }
    duration.onchange=offset.onchange=()=>{
      let time=0;
      for (const [index,node] of Array.from(root.children).entries()) {
        node.querySelector('small').textContent=time.toFixed(1)+'s';
        time+=plan.shots[index].seconds;
      }
      showPicture();
    };
    const a=asset(s.asset);
    offset.parentElement.hidden=a?.kind!=='video';
    offset.disabled=s.locked;
    function showPicture() {
      const picture=row.querySelector('.picture');
      if (a) picture.replaceChildren(preview(a,s.offset,s.seconds));
      else picture.innerHTML='<div class="empty">待补充画面</div>';
      row.querySelector('.warning').textContent=a?.kind==='video' && s.offset+s.seconds>a.duration+.001
        ? '素材剩余时长不足，请缩短镜头或更换素材。' : '';
    }
    showPicture();
    const choice=plan.agent?.choices?.find(c=>c.shot===i+1);
    if (choice) {
      const reason=document.createElement('p');
      reason.className='reason';
      reason.textContent=(choice.asset?'Agent 推荐 · ':s.asset?'待核对 · ':'待补充 · ')+choice.reason;
      row.querySelector('.copy').append(reason);
    }
    root.append(row);
  });
  summary();
}
function add(i) {
  plan.shots.splice(i,0,{text:'',asset:'',cue:'',seconds:3,offset:0,locked:false});
  changed(); render(); $('shots').children[i].querySelector('textarea').focus();
}
$('add').onclick=()=>add(plan.shots.length);
$('aspect').onchange=()=>{plan.landscape=$('aspect').value==='landscape';changed();};
$('voice').onchange=()=>{plan.voice=$('voice').value;$('align').disabled=!plan.voice;changed();};
$('align').onclick=()=>{
  if(plan.shots.some(s=>s.editing?.line||s.locked||s.reuseUid||s.beat?.source))
    return status('已有联合口播、锁定或连续镜头，请在创作空间按实测语句调整剪点，保留动作连续性。',true);
  const factor=asset(plan.voice).duration/total();
  const durations=plan.shots.map(s=>s.seconds*factor);
  if (durations.some(n=>!(n>=.1 && n<=600))) return status('配音与分镜时长相差过大',true);
  let time=0,prev=0;
  plan.shots.forEach((s,i)=>{time+=durations[i];s.seconds=(Math.round(time*1000)-prev)/1000;prev=Math.round(time*1000);});
  changed();render();status('已按比例分配时长，请核对语句和画面后保存');
};
$('match').onclick=()=>{
  matchShots(plan.shots,plan.assets,plan.landscape);changed();render();
  status('已匹配，未命中时保留原画面。请检查后保存');
};
$('agent').onclick=()=>busy(async()=>{
  await save();
  plan=await request('agent');
  render();
  status('等待当前 Agent 匹配');
});
$('cancel').onclick=()=>busy(async()=>{
  plan=await request('cancel');
  status('匹配已取消');
});
let polling=false;
setInterval(async()=>{
  if (working||polling||dirty||plan?.agent?.state!=='pending') return;
  polling=true;
  const previous=plan;
  try {
    const response=await fetch(api+'&action=revision');
    if (!response.ok) throw Error();
    if ((await response.json()).revision!==previous.revision) {
      const updated=await request();
      if (working||plan!==previous||dirty) return;
      plan=updated;
      showAssets(); render(); syncControls();
      status(plan.agent?.state==='done'?'Agent 已匹配并保存，请核对画面':'分镜已更新');
    } else if (!working && plan===previous) status('等待当前 Agent 匹配');
  } catch { if (plan===previous) status('连接中断，正在重试…',true); }
  finally { polling=false; }
},2500);
$('save').onclick=()=>busy(save);
$('upload').onclick=()=>$('files').click();
$('files').onchange=()=>busy(async()=>{
  const files=Array.from($('files').files);
  $('files').value='';
  await save();
  try {
    for (const [i,file] of files.entries()) {
      status('正在分析 '+(i+1)+' / '+files.length+' '+file.name);
      plan=await request('upload',file,'&name='+encodeURIComponent(file.name));
    }
    status('导入完成，可补充标签或点击智能匹配');
  } finally { showAssets(); render(); }
});
$('build').onclick=()=>busy(async()=>{
  await save();
  status('正在生成工程，请稍候…');
  await request('build');
  status('工程已生成，正在打开 Studio…');
  const response=await fetch('/api/projects/'+encodeURIComponent(id)+'/open/latest',{method:'POST'});
  status(response.ok?'工程已生成，可在 Studio 预览':'工程已生成，请从剪辑任务打开预览');
});
busy(async()=>{
  plan=await request();
  if (plan.design) return showDesign();
  $('title').textContent=id.slice(9);
  showAssets();render();status(plan.agent?.state==='pending'?'等待当前 Agent 匹配':'分镜已加载');
});

// Design drafts are for discussion only. Keep the production editor untouched.
function showDesign() {
  const {design,shots}=plan;
  const main=document.querySelector('main');
  main.className='design';
  const node=(parent,tag,value,cls)=>{
    const item=document.createElement(tag);
    if (cls) item.className=cls;
    item.textContent=value;
    parent.append(item);
    return item;
  };
  document.title=design.title+' · 分镜工作台';
  $('title').textContent='分镜工作台';
  $('save').hidden=$('build').hidden=true;
  const frames=shots.flatMap((s,index)=>(s.keyframes||[]).map((f,k)=>({...f,index,k})));
  status(frames.length?'静态关键帧 · 待审阅':'设计稿待确认 · 尚未制作此版');
  main.replaceChildren();
  const nav=node(main,'aside','');
  node(nav,'h2',design.series);
  node(nav,'p',design.scenes.length+' 场　'+shots.length+' 镜　约 '+Number(total().toFixed(1))+' 秒');
  const body=node(main,'section','');
  const bar=node(body,'div','','bar');
  node(bar,'h1',design.title);
  const script=node(bar,'button','通读剧本');
  const detail=node(bar,'button','逐镜审阅');
  node(body,'p',design.logline,'logline');
  const list=node(body,'div','');
  const gallery=frames.length?node(bar,'button','关键帧总览'):null;
  const sheet=node(body,'div','','frameGallery');
  if(gallery) {
    const dialog=node(main,'dialog','','frameDialog');
    dialog.setAttribute('aria-label','关键帧大图');
    const controls=node(dialog,'div','','bar');
    const prev=node(controls,'button','上一张');
    const label=node(controls,'b','');
    const next=node(controls,'button','下一张');
    node(controls,'button','关闭').onclick=()=>dialog.close();
    const picture=node(dialog,'div','','framePicture');
    const caption=node(dialog,'p','');
    let current=0;
    function draw(parent,f) {
      const img=node(parent,'img','');
      img.alt='镜 '+(f.index+1)+' 关键帧';
      img.src=api+'&action=media&file='+encodeURIComponent(f.id);
    }
    const frameSuffix = f => f.frameLabel ? ' · '+f.frameLabel : (f.k?' · 备选':'');
    function view(i){
      current=(i+frames.length)%frames.length;
      const f=frames[current],shot=shots[f.index];
      referenceShot(f.index,f.id);picture.replaceChildren();
      draw(picture,f);
      label.textContent='镜 '+(f.index+1)+frameSuffix(f)+'　'+(current+1)+' / '+frames.length;
      caption.textContent=shot.lens+'　'+shot.cue+(f.note?'　审稿提示 · '+f.note:'');
      if(!dialog.open) dialog.showModal();
    }
    prev.onclick=()=>view(current-1);
    next.onclick=()=>view(current+1);
    dialog.onkeydown=e=>{
      if(e.key==='ArrowLeft') prev.click();
      if(e.key==='ArrowRight') next.click();
    };
    frames.forEach((f,i)=>{
      const b=node(sheet,'button','');
      draw(b,f);
      node(b,'span','镜 '+String(f.index+1).padStart(2,'0')+frameSuffix(f));
      b.onclick=()=>view(i);
    });
    gallery.onclick=()=>mode(true,true);
  }
  function mode(detailed,overview=false) {
    sheet.hidden=!overview;
    list.hidden=overview;
    body.classList.toggle('reading',!detailed);
    for (const button of [script,detail,gallery].filter(Boolean)) {
      const active=button===(overview?gallery:detailed?detail:script);
      button.classList.toggle('primary',active);
      button.setAttribute('aria-pressed',String(active));
    }
  }
  script.onclick=()=>mode(false);
  detail.onclick=()=>mode(true);
  const num=n=>String(n).padStart(2,'0');
  const time=t=>Math.round(t*10)/10+'';
  let start=0;
  design.scenes.forEach((scene,i)=>{
    const section=node(list,'section','','sequence');
    section.id='scene-'+(i+1);
    const link=node(nav,'a',num(i+1)+'　'+scene.title);
    link.href='#'+section.id;
    link.onclick=()=>{if(list.hidden) mode(true);};
    node(link,'span',time(start)+' s');
    node(section,'h2',num(i+1)+'　'+scene.title);
    node(section,'div',scene.setting,'setting');
    node(section,'p',scene.beat,'beat');
    shots.forEach((shot,index)=>{
      if (shot.scene!==i) return;
      const row=node(section,'article','');row.dataset.index=index;row.onclick=e=>{if(!e.target.closest('button'))referenceShot(index);};
      const meta=node(row,'div','','shotMeta');
      node(meta,'b','镜 '+num(index+1));
      node(meta,'span',time(start)+'–'+time(start+shot.seconds)+' 秒');
      start+=shot.seconds;
      frames.forEach((f,k)=>{
        if(f.index!==index) return;
        const thumb=sheet.children[k].cloneNode(true);
        thumb.className='frameThumb';
        thumb.onclick=()=>sheet.children[k].click();
        meta.append(thumb);
      });
      const copy=node(row,'div','','shotCopy');
      node(copy,'b',shot.lens,'lens');
      node(copy,'div',shot.cue,'action');
      if(shot.keyframes?.[0]?.note) node(copy,'p','审稿提示 · '+shot.keyframes[0].note,'frameNote');
      if (shot.text) {
        const dialogue=node(copy,'div','','speech');
        node(dialogue,'b',shot.speaker);
        node(dialogue,'span',shot.text);
      } else node(copy,'div','无对白','silent');
      for (const [key,value] of [['声音',shot.sound],['转场',shot.cut]]) {
        const line=node(copy,'div','','direction');
        node(line,'b',key);
        node(line,'span',value);
      }
    });
  });
  const notes=node(nav,'details','');
  node(notes,'summary','人物、画风与声音');
  for (const line of design.notes) node(notes,'p',line);
  node(nav,'p','可直接在聊天中按镜号提修改意见。确认后再制作。');
  const top=node(nav,'a','回到剧本开头');
  top.href='#';
  mode(true,Boolean(gallery && location.hash==='#frames'));
  if (/^#scene-\d+$/.test(location.hash)) $(location.hash.slice(1))?.scrollIntoView();
}

// The legacy editor and the design reader share the same local selection
// protocol as the project canvas. Unsaved edits cannot address a saved shot.
const storyTab=crypto.randomUUID();
let referenceSeq=0;
const workspace='/api/workspace?'+projectQuery;
async function referenceShot(index,asset){
  if(!plan||working)return;
  const revision=plan.revision;
  const seq=++referenceSeq;
  try{
    const r=await fetch(workspace+'&action=poll');
    const state=await r.json();
    if(seq!==referenceSeq)return;
    const invalid=dirty||state.revision!==revision;
    const result=await fetch(workspace+'&action=context&token='+state.token,{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({tab:storyTab,seq,page:'shots',kind:invalid?'none':'shot',
        indices:invalid?[]:[index],asset:invalid?undefined:asset})
    });
    if(seq!==referenceSeq)return;
    if(!result.ok)throw Error();
    if(invalid){status('请先保存或刷新分镜，再选择引用');return;}
    document.querySelectorAll('article').forEach(el=>el.classList.toggle('referenced',el.dataset.index===String(index)));
    status('已引用镜 '+(index+1)+' · 在 Agent 对话中说修改意见');
  }catch{status('引用未同步，请重新选择',true);}
}
window.addEventListener('pagehide',()=>{
  fetch(workspace+'&action=context',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({tab:storyTab,close:true}),keepalive:true}).catch(()=>{});
});
