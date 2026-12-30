import {repeatedStory} from './directing.mjs';
import {mixGap,sameReturn,visualDuplicate} from './free-review.mjs';
import {paths,pathKind,crowded,mixLimit} from './creative-path.mjs';
import {sharedFrames} from './audience-review.mjs';
// Planning hypotheses, not conversion forecasts. No inventory or generation costs
// enter the commercial assessment.
const unique=a=>[...new Set(a.filter(Boolean))];
const normalized=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/[\p{P}\s]/gu,'');
const different=(a,b)=>normalized(a).length>1&&normalized(b).length>1&&normalized(a)!==normalized(b);
const motives={problem:'需求痛点',comparison:'替代对比',trust:'效果质疑',fit:'适配判断',ease:'使用便利',discovery:'结构揭秘'};
const signals=[
 ['geometry',2,'精确对位',/对准|贴合|接合|卡入|嵌入|插入|align|insert/i],
 ['clearance',3,'狭小空间或碰撞',/间距|窗框|框边|双轨|多轨|余量|狭窄|撞|干涉|障碍|穿模|狭小|clearance|collid/i],
 ['hands',2,'换手或翻转',/换手|试握|翻腕|转腕|换握|翻转|双手|交接|regrip|flip/i],
 ['swap',2,'多个对象交替',/小铲|换工具|切换工具|放下.+再|换到|横移|换轨|交换|switch tools/i],
 ['occlusion',2,'遮挡后重现',/遮挡|遮住|挡住|藏在|被盖|露出|occlu/i],
 ['material',3,'连续物态或颗粒变化',/液体|倒入|喷洒|碎屑|浮屑|粉末|溶解|形变|折叠|pour|deform/i],
 ['camera',2,'运动机位',/环绕|跟拍|移镜|旋转镜头|tracking shot/i],
 ['sequence',2,'连续多步',/一镜到底|不中断|不切镜|连续完成|one take/i]
];
export const hazardKeys=signals.map(s=>s[0]);
export function productionRisk(script,shot,history){
  const b=shot?.blocking;
  const text=shot?[b?.start,b?.action,b?.end,b?.handling?.change,b?.handling?.contact,b?.handling?.force,shot.cue].join(' '):
    [script.scene.condition,script.scene.check,script.pace,script.action,script.demo.target,script.demo.destination].join(' ');
  const found=signals.filter(([key,,,pattern])=>pattern.test(text)||((shot?.beat?.hazards??(!shot?script.scene.hazards:[]))?.includes?.(key))||
    (key==='hands'&&b?.handling&&(b.handling.hands==='both'||b.handling.hands!==b.handling.endHands))||
    (key==='geometry'&&script.demo.operation==='fit'));
  const factors=found.map(x=>x[2]);
  const steps=shot?text.split(/然后|接着|再将|再把|随后/).length:(script.pace?.match(/\d+\s*[–—~-]\s*\d+/g)||[]).length;
  const complex=steps>=(shot?3:5);
  if(complex)factors.push('动作节点密集');
  let points=found.reduce((s,x)=>s+x[1],0)+(complex?3:0);
  if(shot&&shot.seconds<2&&points>=3){points+=2;factors.push('动作窗口不足两秒')}
  const signature=[script.demo.operation,...found.map(x=>x[0]),complex?'dense':'normal',shot&&shot.seconds<2?'short':'standard'].join('/');
  const sample=history?.rows?.find(x=>x.signature===signature);
  const {total=0,failures=0}=sample||{};
  const delta=total<5?0:failures/total>=0.5?2:failures/total>=0.3?1:total>=10&&failures/total<=0.1&&points<5&&points>0?-1:0;
  const experience={model:history?.model,total,failures,delta};
  points+=delta;
  factors.push((history?.model||'未指定模型')+' 同类 '+total+' 条，未通过 '+failures+' 条'+
    (total<5?'，样本不足，仅按动作估计':'，修正 '+(delta>0?'+':'')+delta));
  const level=points>=5?'高':points>=2?'中':'低';
  const mitigation=level==='高'?'按接触或交接点拆段，保持基准；无法拆分则改用连续实拍':
    level==='中'?'锁定机位并检查接触前后关键姿态':'优先复用素材，静态信息无需动态化';
  return {signature,experience,level,points,factors,mitigation};
}
export function commercial(item,refs){
  const {script,strategy}=item,{demo:d,scene:s}=script;
  const question=d.pain+' '+d.benefit;
  const motive=s.motive||(/真的|到底|只是|会不会只|是不是只|实测|质疑|really/i.test(question)?'trust':
    /替代|相比|还需要|还要买|已经有|versus/i.test(question)?'comparison':
    /放得下|兼容|适配|尺寸|间距|几根|能否放|能一起/.test(question)?'fit':
    /为什么|揭秘|what is/i.test(question)?'discovery':
    s.claim==='performance'?'problem':d.operation==='experience'?'ease':d.operation==='fit'?'fit':'discovery');
  const linked=refs.filter(r=>match(r.observation,question+' '+s.condition+' '+d.target));
  const domains=unique(linked.map(r=>new URL(r.url).hostname.replace(/^www\./,'')));
  const decision=r=>['objection','alternative'].includes(r.topic);
  const stake=/打湿|损坏|破损|受潮|还要|一直|反复|麻烦|不够|费|难|卡|漏|松|残留|还在|太慢|一点点|带走|适合|兼容|买前|放得下|扭|打滑|stuck|leak|fit|waste|still|hirap|ulit/i.test(question);
  const alternative=/相比|替代|不用|换成|还是|还要|还需|分工|区分|不再|instead|versus|rather|kaysa/i.test(question);
  const contrast=/前后|对照|两|边界|分别|同一|差异|对比|原位|不变|before|after|both|same/i.test(s.check+s.baseline);
  const mechanism=match(d.basis,[d.target,d.benefit,s.check].join(' '));
  const observable=match(s.check,d.destination)||match(d.target,d.destination);
  const dimensions={
    需求依据:(refs.some(decision)?5:refs.length?2:0)+(linked.length?8:0)+(linked.some(decision)?7:0)+(domains.length>1?5:0),
    购买理由:(stake?10:0)+(alternative?7:0)+(match(d.pain,d.benefit)?5:0)+((stake||alternative)&&strategy?.metric?3:0),
    卖点解释:(['documented','observed'].includes(d.support)?8:2)+(mechanism?9:0)+(match(d.benefit,s.check+' '+d.destination)?8:0),
    可检验性:(contrast?8:0)+(observable?8:0)+(different(d.destination,d.counterexample)&&overlap(d.destination,d.counterexample)<0.6?5:0)+(strategy?.metric?4:0)
  };
  const gaps=[!linked.length&&'未匹配市场观察',!stake&&!alternative&&'缺购买代价或替代选择',!mechanism&&'结构关联待核',!observable&&'验收关联弱'].filter(Boolean);
  return {motive,label:motives[motive],metric:strategy?.metric||'前三秒留存',dimensions,gaps,
    score:Object.values(dimensions).reduce((a,b)=>a+b,0),basis:linked.map(r=>r.id),
    confidence:domains.length>1?'多站文本匹配':domains.length?'单站文本匹配':'待验证假设'};
}
function grams(v){
  const text=normalized(v);
  return new Set(Array.from({length:text.length-1},(_,i)=>text.slice(i,i+2)));
}
function overlap(a,b){
  const x=grams(a),y=grams(b);
  return 2*[...x].filter(k=>y.has(k)).length/(x.size+y.size||1);
}
function match(a,b){
  const words=v=>String(v||'').toLowerCase().match(/[a-z]{4,}/g);
  const x=grams(a),y=grams(b);
  return [...x].some(k=>/[一-龥]{2}/.test(k)&&y.has(k))||
    !!words(a)?.some(k=>k.length>=4&&!['with','that','from','this','same'].includes(k)&&words(b)?.includes(k));
}
const forms={story:'生活故事',challenge:'挑战',reply:'回应质疑',comparison:'对照',reveal:'揭晓',routine:'日常',tutorial:'教程'};
export function appeal(script){
  const {demo:d,scene:s}=script,p=s.pitch;
  const hook=p?.hook||script.opening?.split(' · ').at(-1)||d.pain;
  const turn=p?.turn||s.check,payoff=p?.payoff||d.destination;
  const form=forms[p?.form]||({comparison:'对照',routine:'日常',result:'揭晓'}[script.format]||'教程');
  const tests=[
    [match(hook,[d.pain,d.target,s.baseline].join(' '))&&!/震惊|看完|别划走|必看|猜猜|wait for it/i.test(hook),'首秒脱题或空喊'],
    [/却|反而|竟|还|才|只|到底|对照|另一|相比|换|但是|but|still|instead|pero/i.test(hook+' '+turn),'缺冲突或转折'],
    [match(payoff,s.check+' '+d.benefit)&&overlap(hook,payoff)<0.6,'收尾兑现弱'],
    [!!p&&overlap(hook,turn)<0.6&&overlap(turn,payoff)<0.6,'缺独立三段设计']
  ];
  const gaps=tests.filter(([ok])=>!ok).map(x=>x[1]);
  return {form,beats:[hook,turn,payoff],score:4-gaps.length,gaps};
}
function repeated(a,b){
  const x=a.assessment.creative?.beats,y=b.assessment.creative?.beats;
  if(a.assessment.creative?.frames&&b.assessment.creative?.frames)
    return visualDuplicate(a,b)||x&&y&&x.every((v,i)=>normalized(v)===normalized(y[i]));
  return x&&y&&x.filter((v,i)=>overlap(v,y[i])>=0.68).length>=2;
}
export function profile(item,refs,assessment,history){
  const value=commercial(item,refs),s=item.script.scene,creative=appeal(item.script);
  const risk=assessment.real?{level:'实拍',points:null,factors:['功效必须由实拍证明'],mitigation:'核对原片与连续区间'}:productionRisk(item.script,null,history);
  const request=assessment.blocked?{target:item.script.demo.target,condition:s.condition,place:item.locations[0].place,
    baseline:s.baseline,check:s.check,action:item.script.demo.basis,avoid:item.script.demo.counterexample,fallback:s.fallback}:undefined;
  const method=assessment.blocked?'补同款实拍':assessment.clips.length?'先核对库存区间':
    item.script.demo.operation==='display'&&risk.level==='低'?'静帧示意':risk.level==='高'?'先拆分动作或改实拍':'分段示意';
  return {value,creative,risk,request,method};
}

// Diversity is evaluated across candidate hypotheses. Do not merge production
// difficulty into commercial merit or replace an evidence gap with an AI result.
// A challenger must improve the portfolio without losing a buying path.
// Keep old scripts intact; the caller commits swaps after normal script validation.
export function compete(records,retained,size,duplicate){
  const incumbents=retained.map(x=>({...x,demo:x.script.demo,score:x.assessment.value.score}));
  const challengers=records.filter(x=>!x.reasons.length&&pathKind(x));
  const coverage=rows=>new Set(rows.map(pathKind)).size;
  const quality=(x,others)=>x.score+3*x.assessment.creative.score-
    6*others.filter(y=>sharedFrames(x,y)>0||repeatedStory(x,y)).length;
  const swaps=[];
  while(challengers.length){
    let best;
    for(const row of challengers){
      const rivals=incumbents.filter(x=>sameReturn(row,x)||repeated(row,x)||duplicate(row,x));
      if(!rivals.length&&!mixGap(incumbents,row,size)&&!crowded(incumbents,row,size)&&challengers.length<=size-incumbents.length)continue;
      for(const old of incumbents){
        if(rivals.length&&!rivals.includes(old))continue;
        if(!retained.some(x=>x.candidateId===old.candidateId)||!pathKind(old)||row.score<old.score||
          (row.score===old.score&&row.assessment.creative.score<=old.assessment.creative.score))continue;
        const others=incumbents.filter(x=>x!==old);
        if(mixGap(others,row,size)||crowded(others,row,size)||coverage([...others,row])<coverage(incumbents)||
          others.some(x=>repeated(row,x)||duplicate(row,x)))continue;
        const gain=quality(row,others)-quality(old,others);
        if(gain>0&&(!best||gain>best.gain))best={row,old,gain};
      }
    }
    if(!best)break;
    const {row,old}=best;
    row.replaces=old.candidateId;
    row.selectionReason='替换 '+old.candidateId+'，商业分 '+old.score+' → '+row.score+'，吸引力 '+old.assessment.creative.score+' → '+row.assessment.creative.score+'，购买路径覆盖未减少';
    swaps.push(row);
    incumbents[incumbents.indexOf(old)]=row;
    challengers.splice(challengers.indexOf(row),1);
  }
  return {swaps,incumbents};
}
export function chooseMix(rows,count,duplicates,retained=[]){
  const eligible=rows.filter(r=>!r.reasons.length),chosen=[];
  const form=r=>r.assessment.creative?.form;
  const duplicate=(a,b)=>sameReturn(a,b)||duplicates(a,b)||repeated(a,b);
  const represented=(key,val)=>[...retained,...chosen].some(c=>key(c)===val);
  const motive=r=>r.assessment.value.motive,metric=r=>r.assessment.value.metric;
  while(chosen.length<count){
    const options=eligible.filter(r=>!mixGap([...retained,...chosen],r,count+retained.length)&&!crowded([...retained,...chosen],r,count+retained.length)&&!chosen.includes(r)&&![...retained,...chosen].some(c=>duplicate(r,c)));
    if(!options.length)break;
    const route=r=>r.assessment.insight?.watch?.route;
    const resultType=r=>r.assessment.insight?.watch?.resultType;
    const driver=r=>r.assessment.insight?.watch?.driver;
    const effect=r=>r.assessment.insight?.watch?.effectKey;
    const spread=r=>[driver,effect].filter(k=>k(r)&&!represented(k,k(r))).length*6;
    const contribution=r=>spread(r)+(route(r)&&!represented(route,route(r))?8:0)+
      (resultType(r)&&!represented(resultType,resultType(r))?8:0)+(pathKind(r)&&!represented(pathKind,pathKind(r))?12:0)+r.score-6*[...retained,...chosen].filter(c=>sharedFrames(r,c)>0||repeatedStory(r,c)).length+3*(r.assessment.creative?.score||0)+(count+retained.length===1?0:
      (form(r)&&!represented(form,form(r))?9:0)+(represented(motive,motive(r))?0:14)+(represented(metric,metric(r))?0:4)+
      (r.assessment.real&&![...retained,...chosen].some(c=>c.assessment.real)?10:0));
    // Rank direct rivals on merit first. A new format bonus alone cannot
    // make a weaker version of the same proof displace a stronger one.
    const merit=r=>r.score+3*(r.assessment.creative?.score||0);
    options.sort((a,b)=>merit(b)-merit(a)||b.score-a.score||a.index-b.index);
    const finalists=[];
    for(const option of options)if(!finalists.some(x=>duplicate(option,x)))finalists.push(option);
    finalists.sort((a,b)=>contribution(b)-contribution(a)||b.score-a.score||a.index-b.index);
    const best=finalists[0];
    best.selectionReason=[pathKind(best)&&!represented(pathKind,pathKind(best))&&paths[pathKind(best)],form(best)&&!represented(form,form(best))&&'新增'+form(best),!represented(motive,motive(best))&&'新增'+best.assessment.value.label,
      !represented(metric,metric(best))&&'覆盖'+metric(best),
      best.assessment.real&&![...retained,...chosen].some(c=>c.assessment.real)&&'保留效果证明'].filter(Boolean).join('，')||'同方向商业优先';
    chosen.push(best);
  }
  for(const r of eligible.filter(r=>!chosen.includes(r))){
    const other=[...chosen,...retained].find(c=>duplicate(r,c));
    if(other){r.score=null;r.reasons.push('与候选 '+(other.candidateId??(other.index+1))+(repeated(r,other)?' 的叙事画面重复':' 的购买理由和证明重复'))}
    else if(mixGap([...retained,...chosen],r,count+retained.length))r.reasons.push(mixGap([...retained,...chosen],r,count+retained.length));
    else if(crowded([...retained,...chosen],r,count+retained.length))r.reasons.push(paths[pathKind(r)]+'路径已满或生活故事、疑虑稿集中，补可见使用结果或感官回报');
    else r.reasons.push('备选');
  }
  return chosen;
}
export function portfolio(items,alternates=[],controlled=false){
  const rows=items.filter(x=>x.assessment?.value);
  if(!rows.length)return;
  const summary=x=>({id:x.candidateId||'batch-'+x.no,title:x.title||x.script?.demo?.pain,
    score:x.assessment.value.score,method:x.assessment.method,risk:x.assessment.risk.level});
  const sorted=rows.slice().sort((a,b)=>b.assessment.value.score-a.assessment.value.score);
  const gaps=new Map();
  for(const x of [...sorted,...alternates].sort((a,b)=>b.assessment.value.score-a.assessment.value.score)){
    const r=x.assessment.request;
    if(!r)continue;
    const key=JSON.stringify([r.condition,r.place,r.target,r.baseline,r.action]);
    if(!gaps.has(key))gaps.set(key,{...r,checks:[],avoidances:[],ids:[],priority:x.assessment.value.score});
    const g=gaps.get(key);
    g.ids.push(summary(x).id);
    g.checks=unique([...g.checks,r.check]);g.avoidances=unique([...g.avoidances,r.avoid]);
  }
  const motives=unique(rows.map(x=>x.assessment.value.label)),metrics=unique(rows.map(x=>x.assessment.value.metric));
  const proof=rows.filter(x=>x.assessment.real),available=proof.filter(x=>!x.assessment.blocked);
  const warnings=[];
  const styles=unique(rows.map(r=>r.assessment.creative?.form));
  if(!controlled&&rows.length>1){
    if(rows.some((r,i)=>rows.slice(0,i).some(x=>sharedFrames(x,r)>0||repeatedStory(x,r))))warnings.push('拍法或部分画面相似，核对生活任务、产品直接改变和用户下一步收益');
    if(styles.length&&styles.length<Math.min(3,rows.length))warnings.push('叙事形式集中，改变开场和证明顺序');
    if(rows.some((r,i)=>rows.slice(0,i).some(x=>repeated(x,r))))warnings.push('至少两段画面重复，需改写');
  }
  if(rows.some(r=>r.assessment.creative?.score<2))warnings.push('创意吸引力弱，复核开场冲突和兑现');
  const marginal=rows.map(x=>({...summary(x),motive:x.assessment.value.label,metric:x.assessment.value.metric,
    uniqueMotive:rows.filter(y=>y.assessment.value.motive===x.assessment.value.motive).length===1}));
  const overlaps=unique(marginal.filter(x=>!x.uniqueMotive).map(x=>x.motive));
  const backup=alternates.filter(x=>!x.assessment.blocked).sort((a,b)=>b.score-a.score).map(summary);
  if(rows.length>1&&!controlled){
    if(overlaps.length)warnings.push('动机重合 · '+overlaps.join('、')+'，核对是否改变了证明方法');
    if(motives.length<Math.min(3,rows.length))warnings.push('购买理由集中，补不同需求或顾虑');
    if(metrics.length===1)warnings.push('只有一个测试指标，核对是否刻意做单变量测试');
    if(!proof.length)warnings.push('整组缺少效果证明，先核对是否需要实测方向');
  }
  if(proof.length&&!available.length)warnings.push('效果方向均待实拍，不可用示意代替');
  const next=sorted.filter(x=>!x.assessment.blocked).sort((a,b)=>
    Number(a.assessment.risk.level==='高'&&!a.assessment.clips.length)-Number(b.assessment.risk.level==='高'&&!b.assessment.clips.length));
  const distribution=Object.entries(paths).map(([k,label])=>({label,count:rows.filter(x=>pathKind(x)===k).length})).filter(x=>x.count);
  if(!controlled&&distribution.some(x=>x.count>mixLimit(rows.length)))warnings.push('购买路径过于集中');
  return {distribution,styles,motives,metrics,marginal,backup,proof:proof.length,available:available.length,total:rows.length,controlled,warnings,
    next:next.map(summary),requests:[...gaps.values()],highRisk:rows.filter(x=>x.assessment.risk.level==='高').map(summary)};
}
