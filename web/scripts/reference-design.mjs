// Raw observations stay local. Distinctive choices are supplied by the
// reviewing agent, never inferred from a product category or a pixel score.
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]/gu,'');
function need(ok,message) {
  if (!ok) throw Object.assign(Error(message),{status:400});
}
function field(value,label) {
  need(typeof value==='string' && norm(value).length>=2 && value.length<=400,'请记录'+label);
  return value.trim();
}
export function transferPlan(study,input) {
  const principle=field(input?.principle,'可迁移的使用原理');
  const technique=field(input.technique,'拍摄方法及目的');
  const design=field(input.design,'本次独立场景设计');
  const source=norm([study.setting,study.camera,study.composition,study.light,study.adapt].join(' '));
  need(Array.isArray(input.exclude)&&input.exclude.length<=16,'请标记参考片的独特布景或构图');
  const exclude=input.exclude.map(v=>field(v,'参考片特有细节'));
  need(exclude.every(v=>source.includes(norm(v))),'排除项须来自参考片原始观察');
  const result={principle,technique,design,exclude};
  if(!exclude.length) result.reason=field(input.reason,'参考仅含通用操作、没有独特布景的依据');
  checkDesign({...study,transfer:result},[principle,technique,design].join('。'));
  return result;
}
export function checkDesign(study,text) {
  if(!study) return;
  need(study.transfer,'请先区分使用原理、拍摄方法和独立场景');
  const value=norm(text);
  const copied=study.transfer.exclude.some(v=>value.includes(norm(v))) ||
    [study.setting,study.composition].some(v=>norm(v).length>=8 && value.includes(norm(v)));
  need(!copied,'沿用了参考片特有布景或构图，请保留操作原理，重新设计现场');
}
export function compareReference(study,review) {
  need(review?.video===study.video && JSON.stringify(review.range)===JSON.stringify(study.range),
    '请对照本镜实际参考片段');
  const result={video:study.video,range:[...study.range]};
  for(const key of ['setting','composition','props']){
    const item=review[key];
    need(['different','functional','copied','unclear'].includes(item?.status),'请逐项对比环境、构图与道具');
    result[key]={status:item.status,evidence:field(item.evidence,'参考与成图的具体差异或功能必要性')};
  }
  const states=[result.setting,result.composition,result.props].map(x=>x.status);
  return {result,fail:states.includes('copied'),unknown:states.includes('unclear')||!states.includes('different')};
}
