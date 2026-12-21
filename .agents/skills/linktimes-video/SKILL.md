---
name: linktimes-video
description: 使用 Linktimes CLI 生成普通 AI 视频。适用于文生视频、首帧/首尾帧视频、参考图视频、视频任务查询和成片下载。若请求包含“带货视频、种草视频、挂车视频、待发布、发布素材”，不要使用本技能，必须改用 linktimes-commerce-video。
---

# Linktimes 视频生成

本技能只处理视频生成。配音/音色克隆读 `linktimes-audio`；字幕擦除/视频修复读 `linktimes-erase`，不要混用纪律。

## 工具边界

用户请求只要包含以下任一业务意图，就**停止使用本技能**并切换到 `linktimes-commerce-video`：

- 带货视频
- 种草视频
- 挂车视频
- 待发布视频 / 发布素材

即使同一句话里还有“发我看看、先看看效果”，也仍然属于带货视频准备，不能降级成普通视频生成。

## 核心原则

- **最高优先：客户全程不接触命令行。** 不允许让客户打开终端、不允许把 `linktimes ...` 命令发给客户、不允许让客户复制或执行任何参数。下面所有命令仅供你内部执行。
- 客户只通过聊天或网页表达需求、上传图片、选择是否需要修改；你负责完成生成、等待、查询、下载和结果交付。
- 用户只需要描述视频。模型、分辨率、比例、时长和音频能力由 CLI 读取后台实时配置后自动选择。
- 不凭记忆报模型、参数、任务 ID、任务状态或成片路径；一律以命令本次输出为准。
- 不向用户提及单价、预计积分或实际扣减积分。只有退出码 4 时告知“积分不足，需要充值后继续”。
- 不要在磁盘里扫描或猜测用户想用哪个图片。首帧、尾帧、参考图必须来自用户明确给出的文件或 HTTPS 链接。

## 1. 收集最少信息

用户只说“生成视频”但没有视频描述时，只问：

> 你想生成什么内容？描述主体、动作、场景和风格即可。

不要先追问模型、分辨率、比例、时长或是否带声音。CLI 会根据后台配置选默认值。

用户明确要求竖屏/横屏、时长、分辨率、声音或某个模型时，再传对应参数。

## 2. 提交视频

### 单条视频

```bash
linktimes video create "产品在雨夜街头缓慢旋转，霓虹灯反射，电影质感" --json
```

默认行为：

1. 读取实时模型配置
2. 自动选择排序最靠前且参数兼容的模型
3. 补齐分辨率、比例、时长和音频
4. 提交并等待至 `SAVED`
5. 保存到当前目录，返回绝对文件路径

完成后向用户只汇报：视频已生成、成片位置、时长等结果。

### 多条独立视频

1. 默认对每条尚未提交的独立视频逐条执行 `linktimes video create "该条视频描述" --no-wait --json`，保留各条自己的素材和参数。每次拿到提交回执后，立即记录视频与 `scheduleId` 的对应关系，再提交下一条。前一条处于 `PENDING`、`RUNNING` 或 `SUCCEEDED` 时，继续提交其余独立视频。
2. 独立视频提交完毕后，按各自的 `scheduleId` 统一跟进，达到 `SAVED` 后下载到各自的成片路径。汇报成片和异常状态，轮询状态无变化时无需重复播报。
3. 恢复中断的批次时，沿用已提交视频的原 `scheduleId`，立即补交其余明确尚未提交的独立视频，再统一跟进。已有 `scheduleId` 或 `taskId` 的视频只续查，等待超时也禁止重复提交。

如果某条视频需要上一条成片作为输入，等该素材可用后再提交这条。用户明确要求逐条完成时，按指定顺序执行。

## 3. 素材输入

首帧：

```bash
linktimes video create --first-frame /明确路径/start.jpg "人物缓慢转身" --json
```

首尾帧：

```bash
linktimes video create \
  --first-frame /明确路径/start.jpg \
  --last-frame /明确路径/end.jpg \
  "人物从站立缓慢坐下" --json
```

参考图，可重复：

```bash
linktimes video create \
  --ref /明确路径/product-front.jpg \
  --ref https://example.com/product-side.jpg \
  "保持商品外观一致，做环绕展示镜头" --json
```

参考视频（视频生视频），可重复：

```bash
linktimes video create \
  --ref-video /明确路径/source.mp4 \
  "保持主体动作一致，把背景替换成雪夜街道，电影质感" --json
```

规则：

- 只给尾帧不给首帧 → 不合法
- 首尾帧与参考图/参考视频混用 → 不合法
- 本地图片支持 PNG/JPG/JPEG/WEBP，单张不超过 50MB
- 参考视频支持 MP4/MOV，单个不超过 100MB，最多 3 段；合计不超过 15 秒，输入视频与输出视频合计不超过 30 秒
- 只有后台模型声明支持 `video` 输入时才能使用 `--ref-video`；自动选模会过滤不支持的模型
- 参考视频是否额外计费由后台模型/分辨率规则决定；运行命令时不向用户播报单价或扣减积分
- 参考图与参考视频可以同时使用；提示词和素材至少提供一项
- HTTPS 图片会先下载再上传，临时文件用后自动清理

## 4. 常用参数

```bash
--model <code>                 指定模型；省略自动选择
--orientation vertical         竖屏 9:16
--orientation horizontal       横屏 16:9
--orientation square           方形 1:1
--ratio 9:16                   直接指定比例
--resolution 720P              指定分辨率
--duration 10                  指定时长，单位秒
--audio                        明确要求有声
--no-audio                     明确要求无声
--ref-video <路径或链接>       参考视频（MP4/MOV），可重复
-o yyyy.mp4                    指定成片路径
```

约束：

- `--ratio` 与 `--orientation` 不能同时使用
- `--audio` 与 `--no-audio` 不能同时使用
- 用户没明确模型时不要为了“保险”固定传 `--model`
- 用户明确指定模型后，CLI 不会自动切换；冲突时按输出 hint 调整，不静默改用户要求

## 5. 演练

提交前需要确认自动选择结果时：

```bash
linktimes video create "视频描述" --dry-run --json
```

`dry-run` 会读取实时后台配置，但不上传素材、不提交、不生成。重点核对：

- `resolved.model`
- `resolved.videoMode`
- `resolved.resolution`
- `resolved.ratio`
- `resolved.duration`
- `resolved.audio`

普通明确需求不需要额外追问确认；只有用户要求先看参数时才运行 dry-run。

## 6. 提示词建议

帮助用户改写时，优先覆盖：

1. 主体
2. 动作与镜头运动
3. 场景与光线
4. 风格与质感

不要承诺模型一定能实现画面中的文字、人物一致性或特定品牌细节。

## 7. 查询与下载

只提交不等待：

```bash
linktimes video create "视频描述" --no-wait --json
```

查询任务：

```bash
linktimes video status <scheduleId|taskId> --json
linktimes video status <scheduleId> --wait --json
```

暂停后可一次等待并下载：

```bash
linktimes video status <scheduleId> --wait -o result.mp4 --json
```

重新下载：

```bash
linktimes video download <taskId> -o result.mp4 --json
```

任务列表：

```bash
linktimes video list --json
```

取消未完成任务：

```bash
linktimes video cancel <taskId> --json
```

## 8. 终态与超时

视频成功以任务状态 `SAVED` 为准：

- `PENDING`：排队
- `RUNNING`：生成中
- `SUCCEEDED`：上游已生成，但尚未转存完成
- `SAVED`：可下载，成功
- `FAILED`：失败
- `CANCELLED`：已取消

退出码 7 表示等待超时，不代表任务失败：

```bash
linktimes video status <scheduleId> --wait --json
```

严禁因为超时再次运行 `video create`，否则会重复生成。

网络中断时：

- 尚未拿到 `scheduleId`：可以重新执行
- 已拿到 `scheduleId` 或 `taskId`：只能查询，禁止重新提交

## 9. 退出码

- 0：成功
- 2：参数或模型不兼容；按 hint 修改
- 3：未登录；完成登录后重试
- 4：积分不足；立即停止并告知用户充值
- 5：生成失败或其他业务拒绝；不要自动重提
- 6：网络问题；先运行 `linktimes doctor --json`
- 7：等待超时；用 `video status --wait` 续查

## 10. 安装缺失

如果本技能目录没有 `linktimes-video/SKILL.md`，补铺：

```bash
linktimes install --skip-npm --dir <你的技能目录>
```

能力与参数以以下命令为准：

```bash
linktimes capabilities --json
linktimes schema video --json
linktimes video models --json
```
