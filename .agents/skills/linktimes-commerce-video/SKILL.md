---
name: linktimes-commerce-video
description: 当用户要求生成“带货视频 / 种草视频 / 挂车视频 / 待发布视频 / 带货发布素材”，或查看已审核视频时使用。只要请求包含“带货、种草、挂车、待发布”等业务意图，即使同时说“发我看看、先看看效果”，也必须使用本技能；不要降级为普通视频生成。只有明确不含带货/发布意图的普通视频生成才使用 linktimes-video。
---

# Linktimes 带货视频发布准备

本技能只负责“Linktimes 生成视频 → 客户本地 Agent 审核 → 客户本地交付 → Linktimes 审核标记与视频画像”。不调用 Linktimes 的审核模型，不创建发布任务，也不处理购物车。

## 用户应该怎么说

普通用户不需要知道技能名、命令名、任务 ID、fileId，也不需要主动说“审核”“打标签”。用户只需要描述视频目标，例如：

> 帮我生成一条菲律宾市场的便携风扇种草视频。人物是年轻女性，场景是菲律宾家庭和城市街道。

Agent 自动完成生成、临时下载、本地审核、审核通过后的最终交付、Linktimes 打标和结果汇报。随后 Agent 向用户展示视频效果、文件位置、摘要、关键词和推荐用途。

Agent 负责自动识别并执行本技能。`$linktimes-commerce-video` 只用于开发者强制指定技能或排查技能自动触发问题，不作为普通用户话术。

## 先判断用户意图

生成视频和准备发布是两种不同动作，不能仅因为用户提到国家、产品或“做好发我看看”就自动打标。

Agent 必须按以下优先级路由，禁止根据产品或国家自行猜测：

1. **明确准备发布**：出现“带货视频”“种草视频”“挂车视频”“待发布”“发布素材”“准备发布”“运营后续使用”等意图，进入带货视频准备流程。
2. **明确仅生成**：请求不含“带货、种草、挂车、待发布”等业务意图，且出现“只生成”“生成给我看”“发我看看”“下载给我”“先看看效果”等意图，才进入普通视频生成流程。
3. **明确立即发布**：出现“直接发布”“发布到账号”“挂商品发布”等意图，当前告知尚未实现，只提供发布准备。
4. **当前入口有明确上下文**：用户从“视频生成”进入，默认仅生成；从“带货视频”进入，默认发布准备。Agent 开始前复述一次模式。
5. **仍不明确**：只问一次：“这条视频是只生成给你看，还是审核通过后放进带货视频待发布？”

“带货视频、越南带货视频、产品种草视频、挂车视频、待发布素材”本身就是明确业务意图，优先级高于“发我看看、先看看效果”。只有国家、产品、场景、人物而没有“带货/种草/挂车/待发布/发布”等词时，才视为意图不明确。

| 用户意图 | 典型说法 | Agent 行为 |
|---|---|---|
| 仅生成 | “生成一条菲律宾便携风扇视频，做好发我看看” | 只生成、下载并交付视频；不审核入库、不打标、不进入待发布列表 |
| 准备发布 | “生成一条适合越南市场的带货视频，发我看看” / “生成产品种草视频” / “审核通过后放进待发布” | 生成 → 本地审核 → 通过后输出 → 打标 → 进入已审核视频 |
| 立即发布 | “直接发布到某账号/挂商品” | 当前尚未实现，只说明先完成生成和发布准备，不能承诺直接发布 |

如果用户说“生成一条菲律宾市场的便携风扇带货视频，发我看看”，必须按**带货视频准备**处理：完成生成、本地审核、最终输出、打标后，再把视频和画像发给用户查看。不得只调用普通视频生成就结束。

如果用户只说“生成一条菲律宾产品视频”“做好发我看看”，且没有“带货/种草/挂车/待发布”等业务词，按**仅生成**处理。

如果意图仍不明确，只问一个问题：

> 这条视频是只生成给你看，还是审核通过后放进带货视频待发布？

## 用户纠正判断

用户看到结果后可以用自然语言纠正，不需要指定命名字段：

- “判断错了，这个符合标准” / “我觉得可以” → Agent 将审核状态纠正为 `APPROVED`。
- “判断错了，这个不符合” / “我觉得不行” → Agent 将审核状态纠正为 `REJECTED`，并从运营的已审核通过列表移除。
- 如果原本通过、用户改判不符合：调用 `commerce-video correct --decision rejected`。
- 如果原本未通过、用户改判符合：本地 Agent 更新审核结论后重新调用 `commerce-video mark`；已有审核记录时也可调用 `commerce-video correct --decision approved`。

每次纠正必须带上一句用户原因，例如“用户认为菲律宾生活场景符合要求”。

## 标准执行顺序

视频源必须是 Linktimes 根据用户要求生成的视频，不是用户本地准备或自行上传的视频。

```text
用户提出国家和视频要求
  → linktimes video create --no-download
  → linktimes video status --wait
  → 下载到客户临时目录供本地 Agent 审核
  → 本地 Agent 检查国家背景、人物、视频逻辑和参考图一致性
  ├─ 不通过：删除临时文件，不输出最终成片，不调用 mark
  └─ 通过：
       1. 下载到客户指定的最终输出目录
       2. linktimes commerce-video mark
```

审核前下载的视频只是客户本地 Agent 的临时审查副本。`taskId` 和 `fileId` 始终来自 Linktimes 生成任务，审核结果中的 `fileId` 必须等于 Linktimes 任务的稳定产物。

## 核心边界

- 视频生成仍使用 `linktimes video *`，本技能不改变生成参数和状态机。
- 审核由国家规则、提示词、参考图和客户本地 GPT 模型完成。
- 只有 `decision=APPROVED` 才能调用 `commerce-video mark`。
- `REJECTED` / `NEEDS_HUMAN` 只保留在客户本地，不写入 Linktimes 可发布集合。
- Linktimes 只保存审核摘要和视频画像，不上传关键帧、完整模型输出或审核证据。
- 当前阶段只到“可进入后续发布”的标记，不调用 `publish`。

## 写入审核通过标记

确认审核通过且视频已经输出到客户本地后，再执行：

```bash
linktimes commerce-video mark \
  --task-id <AI视频 taskId> \
  --result ./review-result.json \
  --json
```

先校验不写库：

```bash
linktimes commerce-video mark \
  --task-id <AI视频 taskId> \
  --result ./review-result.json \
  --dry-run --json
```

`taskId` 必须来自 `linktimes video create` 或 `linktimes video status` 的实际输出，禁止猜测。任务必须已经 `SAVED`，并且审核结果里的 `fileId` 必须等于生成任务的稳定产物。

禁止把未经 Linktimes 生成、仅存在于客户本地且没有对应任务 `taskId/fileId` 的视频写入该审核库。

## 审核结果文件

```json
{
  "schemaVersion": "1.0",
  "taskId": "task_xxx",
  "fileId": 123456,
  "reviewId": "review-01J...",
  "countryCode": "PH",
  "profileVersion": "ph-retail-v1",
  "decision": "APPROVED",
  "confidence": 0.92,
  "summary": "一位女性在菲律宾家庭场景中展示便携风扇，最后带出门通勤。",
  "reviewedAt": "2026-11-04T16:20:00+08:00",
  "videoProfile": {
    "title": "家庭场景便携风扇演示",
    "contentType": "PRODUCT_DEMO",
    "targetAudience": "18-35 岁女性",
    "language": "en",
    "keywords": ["便携风扇", "夏季降温", "户外通勤"],
    "scenes": ["家庭客厅", "城市街道"],
    "people": ["年轻女性", "休闲服装"],
    "actions": ["产品展示", "启动使用", "出门携带"],
    "sellingPoints": ["便携", "静音", "多档风力"],
    "hook": "炎热天气下随身降温",
    "cta": "了解更多产品",
    "recommendedUse": "TikTok 产品种草短视频"
  }
}
```

`contentType` 只接受：

`PRODUCT_DEMO` / `UNBOXING` / `TUTORIAL` / `TESTIMONIAL` / `LIFESTYLE` / `COMPARISON` / `OTHER`

`reviewId` 是幂等键。同一个审核结果重试时保持不变；同一视频重新审核时使用新的 `reviewId`。

完整样例见 `reference/review-result.example.json`。

## 查询

```bash
linktimes commerce-video get --task-id <taskId> --json
linktimes commerce-video correct --task-id <taskId> --decision rejected --reason "用户认为画面不符合标准" --json
linktimes commerce-video list --country PH --json
linktimes commerce-video list --content-type PRODUCT_DEMO --keyword 便携风扇 --json
```

列表默认展示同公司全部；`--scope mine` 只看自己的生成记录。

## 审核纪律

1. 国家必须是操作员明确选择的 `countryCode`，不能从人脸推断国籍或族裔。
2. 人物检查只使用客户提供的人物 Brief 和可观察条件，如语言、服装、场景和动作。
3. 视频逻辑必须基于关键帧序列和语音文本判断。
4. 任一关键项不确定、低置信度或命中敏感/受监管宣称时，不得自动标记通过。
5. 模型结论最终仍由客户本地规则引擎判定；本技能不替客户修改审核结论。
6. 国家规则、提示词和参考图都属于客户本地数据，除非客户明确要求，不向 Linktimes 上传。
