# 第三方组件与素材

Linktimes 快剪使用以下外部组件。各组件的许可证独立适用，不因界面品牌或项目名称变化而改变。本项目自身的许可证见 [LICENSE](LICENSE)。

## 灵途快剪

本地工作台和剪辑工具基于[灵途快剪 V0.5 源码](https://github.com/jasonxu591-cmd/lingtu-quickcut/tree/a88f5a2)修改，保留 AGPL-3.0 许可。2026-12-21 合入产品库、模板包、任务与导出审片更新，调整为 Linktimes 账号和模型目录，移除外部上传入口。

## OpenFilm

- 用途：可编辑视频工程、Studio 时间线、画面检查及渲染。
- 本项目锁定的 npm 版本：`0.5.8`，实际依赖以 `web/package-lock.json` 为准。
- 来源：[openfilm/openfilm](https://github.com/openfilm/openfilm)。
- 许可证：MIT，完整声明见 [OpenFilm-MIT.txt](docs/licenses/OpenFilm-MIT.txt)，原声明同时保留在安装后的 `web/node_modules/openfilm/LICENSE`。
- OpenFilm 的传递依赖仍适用各自的许可，随 npm 软件包安装的许可文件需要一并保留。

## Google Noto Emoji

- 用途：本机按需获取并复制到剪辑工程的表情贴纸。
- 来源：[googlefonts/noto-emoji](https://github.com/googlefonts/noto-emoji)。具体获取版本和方法见 [SOURCE.md](web/assets/emoji/noto-emoji/SOURCE.md)。
- 项目保留了上游 [LICENSE](web/assets/emoji/noto-emoji/LICENSE)、[AUTHORS](web/assets/emoji/noto-emoji/AUTHORS)、[CONTRIBUTORS](web/assets/emoji/noto-emoji/CONTRIBUTORS) 以及 [地区旗帜许可说明](web/assets/emoji/noto-emoji/third_party/region-flags/LICENSE)。不同字体、图片及工具资源按其对应许可使用；不要将整个素材库概括为同一许可证。
- 默认仓库不包含整套贴纸 PNG，使用时只下载需要的素材，并保留随附声明。

## FFmpeg 与 FFprobe

- 用途：媒体探测、音频处理、预览代理和成片完整解码检查等本机操作。
- 由本机环境单独提供。具体构建组件和许可证以所安装版本为准，见 [FFmpeg 官方许可说明](https://ffmpeg.org/legal.html)。

## 可选本机转写

`web/scripts/transcribe-local.py` 是可选的本机语音识别辅助入口，使用 faster-whisper 和所选模型。它们不属于默认 npm 依赖；按需准备时保留各自的软件及模型许可。自动识别结果需校对后用于剪辑。
