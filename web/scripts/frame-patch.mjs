// The local compositor never sends project media to a provider.
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {formats,mediaFile,importAsset} from './story-media.mjs';
import {check} from './workspace-model.mjs';

function codec(args,input) {
  return new Promise((resolve,reject)=>{
    const child=execFile('ffmpeg',['-v','error',...args],{encoding:'buffer',maxBuffer:64000000,timeout:30000},
      (err,stdout)=>err?reject(Object.assign(Error('无法读取或校验修订图'),{status:400})):resolve(stdout));
    child.stdin.on('error',()=>{});
    child.stdin.end(input);
  });
}
export const decode=(path,bytes)=>codec([...formats,'-i',path||'pipe:0','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],bytes);
const hash=b=>createHash('sha256').update(b).digest('hex');
export function maskRows(width,height,polygon,invert=false) {
  check(Number.isInteger(width)&&Number.isInteger(height)&&width>0&&height>0&&width*height<=16000000,'请核对画面尺寸');
  check(typeof invert==='boolean' && Array.isArray(polygon) && polygon.length>=3 && polygon.length<=128 &&
    polygon.every(p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=1)),'请提供归一化区域轮廓');
  const points=polygon.map(([x,y])=>[x*width,y*height]);
  const mask=Buffer.alloc(width*height,Number(invert));
  for(let y=0;y<height;y++){
    const crossings=[];
    for(let i=0;i<points.length;i++){
      const [a,b]=points[i], [c,d]=points[(i+1)%points.length];
      if((b>y+.5)!==(d>y+.5)) crossings.push(Math.ceil(a+(y+.5-b)*(c-a)/(d-b)-.5));
    }
    crossings.sort((a,b)=>a-b);
    for(let i=0;i<crossings.length;i+=2) mask.fill(Number(!invert),y*width+crossings[i],y*width+crossings[i+1]);
  }
  check(mask.includes(0)&&mask.includes(1),'需要同时保留修改区和保护区');
  return mask;
}
export async function composite(base,donor,width,height,polygon,invert=false) {
  const mask=maskRows(width,height,polygon,invert);
  check(base.length===mask.length*3 && donor.length===base.length,'像素尺寸不一致');
  const out=Buffer.from(base);
  let changed=0;
  for(let i=0;i<mask.length;i++) if(mask[i]){
    const k=i*3;
    if(base.readUIntBE(k,3)!==donor.readUIntBE(k,3)) changed++;
    donor.copy(out,k,k,k+3);
  }
  check(changed>0,'局部修正没有改变任何像素');
  const png=await codec(['-f','rawvideo','-pix_fmt','rgb24','-s',width+'x'+height,'-i','pipe:0','-frames:v','1','-c:v','png','-f','image2pipe','pipe:1'],out);
  const actual=await decode(null,png);
  check(actual.equals(out),'编码回读不一致');
  let protectedPixels=0;
  for(let i=0;i<mask.length;i++) if(!mask[i]){
    protectedPixels++;
    check(actual.readUIntBE(i*3,3)===base.readUIntBE(i*3,3),'保护区域出现变化，已拒绝修订');
  }
  return {png,proof:{polygon,invert,width,height,changed,protectedPixels,baseHash:hash(base),donorHash:hash(donor),resultHash:hash(actual)}};
}
export async function renderPatch(dir,plan,baseId,input,rejected=[]) {
  const [base,donor]=[baseId,input.donor].map(id=>plan.assets.find(a=>a.id===id));
  check(base && donor && base!==donor && [base,donor].every(a=>a.kind==='image'&&!a.instructionsOnly&&!a.pendingRun&&['实拍','可剪素材'].includes(a.role)),'只允许使用可剪画面，禁止使用参考片或说明图');
  check(base.width===donor.width && base.height===donor.height,'先对齐两张画面的尺寸与机位');
  const [a,b]=await Promise.all([base,donor].map(x=>decode(mediaFile(dir,x.id).path)));
  const {png,proof}=await composite(a,b,base.width,base.height,input.polygon,input.invert);
  check(!rejected.includes(proof.resultHash),'修订与已失败的版本相同');
  const asset=await importAsset(dir,'局部修订.png',Readable.from([png]));
  asset.role='可剪素材';
  return {asset,proof};
}
