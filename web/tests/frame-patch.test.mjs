import test from 'node:test';
import assert from 'node:assert/strict';
import {composite,decode,maskRows} from '../scripts/frame-patch.mjs';
import {productionView,productionChange} from '../scripts/shot-production.mjs';
import {change} from '../scripts/workspace-model.mjs';
import {sceneView,reviewScenes} from '../scripts/scene-review.mjs';
import {grip,seen,visual} from './handling-fixtures.mjs';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';

const half=[[0,0],[.5,0],[.5,1],[0,1]];
test('局部合成保护区、反选和退化轮廓',async()=>{
  for(const invert of [true,false]){
    const a=Buffer.alloc(300,12),b=Buffer.alloc(300,44);
    const result=await composite(a,b,10,10,half,invert);
    assert.equal(result.proof.protectedPixels,50);
    const rgb=await decode(null,result.png);
    for(let i=0;i<100;i++) assert.equal(rgb[i*3],(i%10<5)!==invert?44:12);
  }
  assert.throws(()=>maskRows(10,10,[[0,0],[1,1],[0,0]]));
  assert.throws(()=>maskRows(10,10,[[0,0],[1,1],[0,2]]));
});
test('不同产品的已审区域不随失败版本漂移，回归证据缺失或边缘破损均不放行',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'qc-patch-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  mkdirSync(join(dir,'01-原素材'));
  const p={revision:0,shots:[],assets:[],workspace:{route:'creative',runs:[]}};
  for(const n of [12,44,67]){
    const id=randomUUID()+'.png';
    const {png}=await composite(Buffer.alloc(300,n),Buffer.alloc(300,n+1),10,10,half);
    writeFileSync(join(dir,'01-原素材',id),png);
    p.assets.push({id,width:10,height:10,kind:'image',role:'可剪素材'});
  }
  const location={mode:'ugc',market:'英国',place:'书房',person:'读者',product:'台灯',light:'窗光',layout:'桌面',camera:'固定手机',trigger:'看书',basis:'使用',avoid:'棚拍'};
  change(p,{action:'ideas',ideas:[{title:'阅读',detail:'开灯',locations:[location]}]});
  change(p,{action:'choose',index:0});
  change(p,{action:'draft',shots:[{seconds:2,blocking:{handling:grip,start:'关',end:'开',action:'按开关'}}]});
  change(p,{action:'approve',key:'script'});
  const uid=p.shots[0].uid,base=p.assets[0].id;
  change(p,{action:'sceneFrame',uid,asset:base});
  const review=extra=>reviewScenes(p,null,[{uid,stage:'image',key:sceneView(p).shots[0].image.key,verdict:'pass',visual,handling:seen,
    observed:location,problems:[],evidence:'桌面',recheck:'对照按键位置',reality:{context:'inUse',framing:'incidental',background:'natural',surroundings:'书本',viewpoint:'固定'},...extra}]);
  review({verdict:'fail',cause:'手部',fix:'重做手部'});
  const patch=(id,donor)=>productionChange(dir,p,{op:'patch',scope:'shot',uid,base:id,donor,key:productionView(p).next.key,polygon:half,target:'action',fix:'替换手部'});
  await patch(base,p.assets[1].id);
  assert.throws(()=>review({}),/基准/);
  const ok={status:'ok',evidence:'与原画位置相同'};
  const regression={base,scene:ok,action:ok,product:ok,edge:ok};
  review({regression:{...regression,edge:{status:'fail',evidence:'手指断开'}}});
  const failed=productionView(p).next;
  assert.equal(failed.base,base);
  await assert.rejects(patch(failed.asset,p.assets[2].id),/基准/);
  await patch(base,p.assets[2].id);
  review({regression});
  assert.equal(productionView(p).rows[0].status,'pass');
});
