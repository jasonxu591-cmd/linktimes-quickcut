---
name: linktimes-quickcut
description: 在 Linktimes 快剪项目中剪辑用户提供的视频或素材，生成可编辑 OpenFilm 工程，预览改稿并在确认后导出；包含录屏口播、素材混剪、任务归档和成片核验。云生成操作另读对应 Linktimes 技能。
---

# Linktimes 快剪

在本项目根目录操作，运行路径相对于项目根目录。全部命令由 Agent 执行，用户只需提供素材、选择音色、预览和确认，不要求用户打开终端或输入任务 ID。

## 剪辑与归档

1. 读取项目根目录 `AGENTS.md`。仅使用用户明确提供的素材，保留原文件名复制到 `交付目录/YYYYMMDD_主题/01-原素材/`。已有归档素材直接复用，不扫描其他目录补素材。
2. 使用工作台已创建的归档，或建立同样的三个目录：`01-原素材/`、`02-剪辑工程/latest/`、`03-交付/latest/`。读取已保存的剪辑需求再确定剪点、章节、布局和字幕。
3. 用 `npm --prefix web run task -- 归档目录 editing 当前步骤` 登记分析、校对和改稿；阶段变化时更新，长阶段至少每 30 分钟更新一次。素材缺失或等待用户选择时用 `paused`。
4. 生成工程后先做画面检查，登记 `ready` 并提供预览。用户明确确认当前版本后才导出最终成片；“素材对了”“按这个方向做”不等于确认导出。
5. 导出后做技术核验及画面/声音抽查，更新当前交付目录与 `exported` 状态。交付只汇报成片及字幕、封面等实际生成的文件。

同一条视频的修改更新当前 `latest`。生成器拒绝覆盖已有工程时，先在临时目录生成并验证，再更新当前工程，不覆盖用户在 Studio 的手工修改。独立版本只按用户要求保留。

## 工程生成入口

录屏口播保留原声时：

```sh
npm --prefix web run edit-recording -- 剪辑计划.json 工程目录
```

计划 JSON 需要 `source`、`title`、`keep`、`captions`、`chapters`。`keep` 是按原片时间递增且不重叠的 `[开始秒,结束秒]` 数组；`captions` 指向原片时间轴的字幕数组，每项为 `{start,end,text}`；`chapters` 为 `{sourceAt,label}` 数组。输入路径相对于计划文件。当前脚本使用固定录屏布局，需按真实素材核对尺寸与裁切。

素材与单独配音组合时：

```sh
npm --prefix web run build -- 项目配置.json 工程目录
```

配置需要 `voiceover` 和 `segments`，可设置 `width`、`height`、`title`、`badge`、`cta`、`disclaimer`、`music`。每段为 `{text,start,end,file,in,position}`；`start/end` 是成片时间，`in` 是原素材入点，`position` 如 `50% 50%`。各段连续，原素材长度足够，最后结束点与配音长度相差不超过 0.08 秒。输入路径相对于配置文件。

本机转写辅助 `web/scripts/transcribe-local.py` 需单独准备 faster-whisper 和模型，输出对象中的 `segments` 需校对并转换为录屏生成器要求的字幕数组。不要仅凭自动识别结果删掉口播。

## 预览、字幕与交付

```sh
npm --prefix web run preview -- 工程目录
npm --prefix web run check -- 工程目录
npm --prefix web run render -- 工程目录 --subtitles
npm --prefix web run verify -- 工程目录
```

预览默认只返回 Studio 地址；用户从工作台点击“打开工程”时可由浏览器打开。确认后导出带字幕版使用 `--subtitles`。明确要求无字幕时省略该参数，交付不附 SRT。

Studio 字幕源是工程内音频旁的 VTT。根目录 `subtitles.srt` 和 `manifest.json` 是生成快照；在 Studio 修改字幕或时间线后，从当前工程导出最新字幕，核对时长、内容和烧录效果，再归档交付。`verify` 只检查尺寸、时长和解码，不能证明字幕正确或可见。

## 需要云生成时再读取

- [配音、音色与配音字幕](../linktimes-audio/SKILL.md)：立即列真实音色供选择，确认文案和音色后提交。
- [图片、商品套图、热门市场图](../linktimes-image/SKILL.md)：遵守参考图来源和调研分流。
- [普通 AI 视频](../linktimes-video/SKILL.md)：按实时配置选默认参数。
- [带货、种草、挂车与待发布视频](../linktimes-commerce-video/SKILL.md)：业务意图优先，不能因“发我看看”降级。
- [字幕擦除与修复](../linktimes-erase/SKILL.md)：先明确用户素材和档位，批处理先给文件清单再确认执行。

已有素材的本地混剪不需要伪造 Linktimes 生成任务，不能写进 AI 生成视频的审核库。生成任务的回执和本地文件及时记入项目，保存原任务 ID 供恢复；等待超时只续查原任务，禁止重复提交。

仅处理已有素材不需要登录。云能力的登录与任务操作在用户主机执行；不把访问令牌、一次性登录链接、账户配置或供应商密钥写进剪辑工程或交付内容。
