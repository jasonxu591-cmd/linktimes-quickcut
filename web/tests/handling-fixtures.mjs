export const grip={hands:'right',endHands:'right',camera:'mounted',contact:'右手包握把手',finish:'右手包握把手',force:'手腕中立向前推',basis:'把手留有掌宽空间'};
export const seen={hands:'right',contact:'ok',posture:'ok',force:'ok',continuity:'ok',evidence:'右掌握柄，手腕与前臂对齐'};
export const motion={...seen,endHands:'right',motion:'平稳推至前端',times:[.1,.5,.9]};
export const reference={hands:'both',contact:'双手扶住两侧',movement:'向内压',finish:'两手松开'};

export const visual=Object.fromEntries(Object.entries({scale:'掌宽与把手接近',structure:'把手轮廓一致',fit:'掌心贴合',space:'前方留有路径',purpose:'可见操作目标',realism:'自然窗光'}).map(([k,evidence])=>[k,{status:'ok',evidence}]));
export const changePlan={expected:'change',before:'目标处于初态',during:'接触后持续移动',after:'目标移至终点',limit:'支撑面保持不动',basis:'外力推动'};
export const observedChange={before:'物体靠后',during:'沿推力方向滑动',after:'物体靠前',limit:'桌面不动',outcome:'change',timing:'ok',scope:'ok',mechanism:'ok',strength:'natural'};
