# Linktimes 快剪协作约定

## 与用户协作

- 全程用中文说明进展。用户通过聊天、上传素材和工作台表达需求，所有命令由 Agent 执行，不要求用户打开终端、复制命令或输入任务 ID。
- 本项目是本机剪辑工作台，使用 OpenFilm 工程预览和导出，云生成能力通过 Linktimes CLI 接入。不要声称网页已内置独立 AI 剪辑服务、云时间线或一键社交发布。
- 视频剪辑任务先读 [.agents/skills/linktimes-quickcut/SKILL.md](.agents/skills/linktimes-quickcut/SKILL.md)。技术开发和测试不等于制作用户成片，不要把演示导出当作用户确认。

## 素材与剪辑

- 只处理用户明确给出的文件、文件夹或可访问链接，不自行扫盘猜素材。分享页面无法读取时说明原因，请用户提供视频文件，不调用原平台的下载命令。
- 每条视频重新分析剪点、字幕、章节、时长和必要遮罩。参考上一条的风格不能复用上一条的具体字幕、坐标和时间数据。
- 保留原片，不原地覆盖。先提供可预览的工程，用户明确确认当前版本后再导出交付；确认素材或方向不等于确认成片。
- 修改字幕或时间线后同步核对当前字幕、底板和交付文件。Studio 的字幕以工程内音频旁 VTT 为准，生成时的 SRT 与 manifest 只是快照。
- 本地技术核验不代替完整动态审看与听音。导出后核对字幕可见性、画面布局、音画长度，并完成完整解码检查。
- 不自动添加网站角标、站外引流或固定品牌标签。发布文案和平台标签按用户要求与该版成片内容编写。

## Linktimes CLI 与技能路由

业务操作前完整读取项目内对应技能，参数、音色、模型、任务 ID 和状态以当场 CLI 输出为准：

| 需求 | 技能 |
| --- | --- |
| 配音、试听音色、音色克隆、配音字幕 | [.agents/skills/linktimes-audio/SKILL.md](.agents/skills/linktimes-audio/SKILL.md) |
| 普通图片、商品套图、热门市场图 | [.agents/skills/linktimes-image/SKILL.md](.agents/skills/linktimes-image/SKILL.md) |
| 普通 AI 视频生成 | [.agents/skills/linktimes-video/SKILL.md](.agents/skills/linktimes-video/SKILL.md) |
| 带货、种草、挂车、待发布视频或发布素材 | [.agents/skills/linktimes-commerce-video/SKILL.md](.agents/skills/linktimes-commerce-video/SKILL.md) |
| 擦字幕、视频修复 | [.agents/skills/linktimes-erase/SKILL.md](.agents/skills/linktimes-erase/SKILL.md) |

- 有带货或发布准备意图时，优先 commerce-video，即使同时说“发我看看”也不降级为普通生成。本地混剪成片没有 Linktimes 生成任务的稳定 `taskId/fileId`，不得伪造任务或写入 AI 生成视频审核库。
- 仅处理已有素材时跳过云生成检查。需要云能力时先用 `linktimes capabilities --json`、`linktimes schema --json` 和对应模型查询确认能力。
- 登录由本机 Linktimes CLI 运行 `linktimes auth login` 自动打开本机浏览器，不加 `--no-browser`，不要重复打开一次性登录链接，不把登录链接、令牌或配置写进工程或前端响应。
- 配音缺音色时立即查询并列出真实音色供用户选择，不随机发声。擦除缺素材时只询问来源；批处理按技能先预览清单，再经确认执行。
- 不向用户报告单价、预计或实际扣减积分；退出码 4 时停止并告知充值。退出码 7 表示仍在等待，沿用已保存的原任务续查，禁止重新提交；擦除批次使用原批次文件续跑。
- 业务命令提示 CLI 新版本时，先说明新增能力并按当前技能更新，重新读取 `linktimes agent-guide --json` 后继续；用户明确拒绝升级时保留当前版本。
- doctor 的 gateway 探针因该环境不存在的路径返回 404 时，只要其他项正常且实际业务接口可用，不仅凭 `ready=false` 判定故障。

## 项目归档与任务状态

- 归档目录为 `交付目录/YYYYMMDD_主题/`，原素材放 `01-原素材/`，工程放 `02-剪辑工程/latest/`，确认后的成片、适用字幕和选定封面放 `03-交付/latest/`。
- 同一视频的修订更新当前 `latest`；只有用户要求保留旧稿或独立版本时新增版本。生成器需要空输出目录时，先在临时目录生成、校验，再更新当前工程，保留用户的 Studio 编辑。
- 对于脚本外工作，用 `npm --prefix web run task -- 归档目录 editing 当前步骤` 登记。阶段变化时更新，长阶段至少每 30 分钟更新一次；等待素材或主动暂停用 `paused`，工程可预览用 `ready`，成片核验并归档后用 `exported`。
- 生成任务回执及时落盘，保存原任务 ID、参数、下载路径及所属分镜。改字幕只更新字幕和渲染，换镜头不重新配音；仅对明确需要重做的生成内容创建新任务。
- `.workflow/projects.sqlite` 与归档素材属于本机工作数据，备份一并保留，不提交到代码仓库。

## 表情与外部组件

- Noto 表情按 [来源说明](web/assets/emoji/noto-emoji/SOURCE.md) 按需获取，使用 `npm --prefix web run emoji -- 表情 工程目录` 复制到工程，预览和导出读取同一份本机素材。
- 保留 OpenFilm 与 Noto 等组件的版权及许可文件。修改依赖集成时按锁定版本验证预览、字幕和渲染。
