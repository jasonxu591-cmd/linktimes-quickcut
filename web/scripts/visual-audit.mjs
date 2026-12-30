// A verdict must be supported by observations from the current media.
const checks={
  scale:['产品与人体或环境比例失真','按参考中的手掌或周边物体还原产品尺度'],
  structure:['产品结构不符','比对商品图，恢复轮廓、部件数量和工作面形状'],
  fit:['接触关系不成立','按真实支撑面校准接触位置、方向和间隙'],
  space:['动作空间不足','拉远机位并在运动方向留出完整操作空间'],
  purpose:['镜头目的不清','让本镜要证明的状态清楚可见'],
  realism:['现场感不足','采用使用者自然视角和现场光线，保留日常环境细节']
};
export function visualAudit(input) {
  const result={},issues=[],fixes=[];
  let unknown=false;
  for (const [key,[label,fix]] of Object.entries(checks)) {
    const item=input?.[key];
    if (!['ok','fail','unclear'].includes(item?.status) || typeof item.evidence!=='string' ||
        !item.evidence.trim() || item.evidence.length>400)
      throw Object.assign(Error('缺少逐项画面核验 '+key+' · '+fix),{status:400});
    result[key]={status:item.status,evidence:item.evidence.trim()};
    if (item.status==='fail') {issues.push(label); fixes.push(fix);}
    if (item.status==='unclear') unknown=true;
  }
  return {result,issues,unknown,fixes};
}
