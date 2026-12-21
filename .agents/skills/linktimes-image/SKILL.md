---
name: linktimes-image
description: 使用 Linktimes CLI 生成普通图片、商品套图或热门市场图。适用于提示词生图、参考图生图、1–6 张商品原图制作六类套图、市场趋势调研后生成、图片任务查询和下载。
---

# Linktimes 图片生成

本技能只处理图片生成。配音读 `linktimes-audio`，视频读 `linktimes-video`，字幕擦除读 `linktimes-erase`，不要混用纪律。

## 核心原则

- **客户全程不接触命令行。** 所有命令由你执行，不要把命令、参数、taskId 或 scheduleId 发给客户。
- 客户只需要描述图片需求或上传参考图。
- 不凭记忆报模型、参数、任务 ID、状态或文件路径，一律以命令本次输出为准。
- 不向客户提及单价、预计积分或实际扣减积分。只有退出码 4 时说明积分不足。
- 参考图必须来自客户明确给出的文件或 HTTPS 链接，禁止扫盘猜测。

## 1. 普通图片生成

用户给了画面描述时，直接生成：

```bash
linktimes image create "用户明确描述的图片内容" --json
```

用户上传参考图并要求保留商品或主体特征：

```bash
linktimes image create \
  "保留参考商品外观，生成简洁商业主图" \
  --ref /明确路径/product.jpg \
  -o /明确输出目录/ \
  --json
```

规则：

- 位置提示词、`--prompt`、`--prompt-file` 三选一。
- 未指定模型、比例、分辨率和画质时由 CLI 根据实时配置选择有价组合。
- 客户显式指定的参数不静默改写；参数冲突时按命令 hint 调整。
- 默认等待完成并保存到本地。
- `--n` 可生成多张候选，但它们是同一提示词的自由生成，不是套图。

## 2. 商品套图

客户要“商品套图”“主图/场景图/卖点图/细节图/氛围图/广告图”，或上传同一商品的多张原图要求成套生成时，使用：

```bash
linktimes image suite \
  --product-name "客户给出的商品名称" \
  --selling-points "真实卖点1、真实卖点2" \
  --ref /明确路径/front.jpg \
  --ref /明确路径/side.jpg \
  --counts hero=1,scene=2,selling=1,detail=1,mood=1,ad=1 \
  -o /明确输出目录/ \
  --json
```

规则：

- 只接受同一商品的 1–6 张原图；素材路径必须由客户明确给出。不清楚是否同一商品时先确认。
- 商品名称必须有事实依据；客户没给时应只问商品名称/真实卖点等必要信息，不要求客户提供命令行参数。
- 六类 key 固定为 `hero / scene / selling / detail / mood / ad`，分别对应主图、场景图、卖点图、细节图、氛围图、广告图。
- `--counts` 每类 0–4 张，合计 1–12 张；省略时六类各 1 张。
- 平台会让每张使用独立提示词，同时重复商品一致性约束。不要用 `image create --n` 冒充套图。
- 可先加 `--dry-run --json` 审阅 `plan[]`，不上传、不提交、不生成。
- 超时只续查原套图；部分成功时先交付成功图片，失败项单独补做，严禁重跑整组。

## 3. 热门市场图

用户说“生成热门市场图”“生成美国市场热门家居图”“生成东南亚爆款美妆图”等，不需要提供图片提示词。

### 3.1 无需调研

当用户只说“生成热门市场图”，没有市场、品类或趋势要求：

```bash
linktimes image hot --json
```

有商品图时：

```bash
linktimes image hot --ref /明确路径/product.jpg -o /明确输出目录/ --json
```

直接使用内置热门市场 Prompt，不要追问提示词。

### 3.2 自动调研

当用户输入包含以下任一内容时，自动进入调研，不要让用户再说“去调研”：

- 明确市场：美国、英国、东南亚、全球；
- 商品品类：家居、美妆、户外、服饰、数码、食品等；
- 趋势意图：热门、爆款、最近流行、市场趋势。

执行顺序：

1. 使用你当前可用的浏览器、搜索、官方数据或用户已授权数据调研目标市场和品类；
2. 提炼构图、色彩、光线、背景、材质表达、信息密度、文案安全区等可迁移特征；
3. 记录来源类型、采集时间和授权状态；
4. 生成 TrendBrief；
5. 通过 stdin 交给 `image hot`；
6. CLI 合并内置 Prompt 后生成图片。

TrendBrief 示例：

```json
{
  "market": "US",
  "category": "home",
  "period": "2026-11",
  "signals": {
    "composition": ["主体居中", "大面积留白", "低视觉噪音"],
    "palette": ["暖中性色", "米白", "低饱和绿"],
    "lighting": ["明亮自然光", "轻微硬阴影"],
    "background": ["真实家居环境", "适度虚化"],
    "copySafeArea": ["右侧留白"],
    "density": ["clean"]
  },
  "avoid": ["竞品 Logo", "可识别人物肖像", "具体品牌包装", "受版权保护的角色形象"],
  "sources": [
    {
      "type": "official-api",
      "capturedAt": "2026-11-04T12:00:00+08:00",
      "rights": "analysis-only"
    }
  ]
}
```

调用：

```bash
linktimes image hot \
  --trend-brief - \
  --ref /明确路径/product.jpg \
  -o /明确输出目录/ \
  --json
```

命令的 stdin 必须是 TrendBrief JSON 本身。

### 3.3 调研素材纪律

- 默认只把第三方热门图用于趋势分析，不把图片 URL 传入 `--ref`。
- 不使用竞品图、品牌 Logo、可识别人物肖像或受版权保护的角色直接生成。
- 优先官方 API、客户自己的店铺数据和明确授权的素材。
- 浏览器抓取必须遵守目标平台条款。
- 没有足够来源时不得编造“近期爆款趋势”。
- 如果客户明确提供有授权的趋势参考图，才可以追加到 `--ref`，并与商品图共享最多 4 张额度。

## 4. 调研失败：必须让用户裁决

调研超时、来源不足、无法访问、Agent 没有浏览器工具或 TrendBrief 校验失败时：

1. **立即停止，不调用 `image hot` 的生成步骤。**
2. 不自动改用内置 Prompt，不生成图片。
3. 向客户说明“这轮调研失败，因此还没有开始生成图片”。
4. 让客户选择：
   - 重试调研；
   - 跳过调研，使用内置热门 Prompt；
   - 补充目标市场、商品品类或授权参考素材；
   - 取消。

`image hot` 在调研失败时可能返回 `code=IMAGE_RESEARCH_FAILED`。看到后不要自行重试多次，也不要偷偷追加 `--no-research`。

只有客户明确选择“使用内置 Prompt”后，才可以执行：

```bash
linktimes image hot --no-research --json
```

## 5. 参数选择

常用参数：

```bash
--model <code>              指定模型
--ratio 4:5                 指定比例
--resolution 2K             指定分辨率
--quality <值>              指定画质或 ext 模型版本
--n 2                       生成 2 张候选
--ref <路径|HTTPS>          参考图，可重复；自由生图最多 4 张，商品套图 1–6 张
-o <文件|目录>              输出位置
--force                     覆盖显式同名文件
--no-download               只返回临时链接
--no-wait                   只提交，不等待
--timeout 600               等待秒数
--dry-run                   只解析参数，不上传不提交
```

模型和参数以以下命令为准：

```bash
linktimes image models --json
linktimes schema image --json
```

不要为了“保险”固定指定模型。客户没有要求时让 CLI 自动选择。

## 6. 查询、下载与超时

```bash
linktimes image status <scheduleId|taskId> --json
linktimes image status <scheduleId> --wait --json
linktimes image download <scheduleId|taskId> -o /明确目录/ --json
linktimes image list --json
linktimes image cancel <taskId> --json
```

成功以任务状态 `SAVED` 为准。

退出码 7 表示等待超时，不代表任务失败：

```bash
linktimes image status <scheduleId> --wait --json
```

严禁因超时重新执行 `image create`、`image suite` 或 `image hot`，否则会重复生成。
下载失败只允许重新 `image download`，不要重新生成。

## 7. 退出码

- 0：成功；部分图片失败时查看 `failed[]`
- 2：参数错误，请求未发出
- 3：未登录，完成登录后继续
- 4：积分不足，立即停止并告知客户充值
- 5：业务拒绝；`IMAGE_RESEARCH_FAILED` 必须让客户裁决
- 6：网络问题，先运行 `linktimes doctor --json`
- 7：等待超时，只能续查

## 8. 结果表达

生成成功后只汇报：

- 图片已经生成；
- 成功数量和失败数量；
- 本地文件位置；
- 失败原因和可继续动作。

商品套图还应在任务详情中按主图、场景图、卖点图、细节图、氛围图、广告图说明成功项，方便客户核对。

不要展示预签名 URL 作为最终交付物，不要把积分、单价或计费信息写进对客户的回复。
