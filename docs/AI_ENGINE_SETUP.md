# 谱见 AI：AI 引擎接入准备

## 当前状态

前端已具备本地音频导入、试听和波形预览。本次分支增加了 Cloudflare Worker API 入口：

- `GET /api/health`：检查 API 是否可用，以及是否配置了识别服务。
- `POST /api/transcribe`：接收音频文件、识别精度和目标声部，再转发到配置的识别服务。
- 音频大小限制：25 MB。
- 支持扩展名：MP3、WAV、M4A、FLAC、OGG、AAC、AIFF。

**重要：这还不是已经完成的 AI 模型。** Worker 是安全的服务端接入层；必须先选定并配置实际的音乐转录服务，才会执行模型推理。未配置时，接口会返回 503，并且不会把音频发送给第三方服务。

## 识别服务接口约定

在 Cloudflare Worker 的 Secrets/Variables 中配置：

- `AI_TRANSCRIPTION_API_URL`：识别服务的 HTTPS 接口地址。
- `AI_TRANSCRIPTION_API_TOKEN`：识别服务访问令牌（必须作为 Secret 保存）。

Worker 会以 `multipart/form-data` 转发以下字段：

- `audio`：原始音频文件
- `quality`：`standard` 或 `high`
- `instruments`：JSON 字符串，例如 `["vocals","drums","bass"]`

识别服务应返回 JSON。建议异步任务协议：首次响应返回 `job_id` 和 `status`；后续再增加任务状态查询与结果下载接口。具体字段需要根据最终选定的模型服务适配，不能在未选服务前假定其 API 格式。

## 下一步

1. 确定实际模型/服务：音源分离（如 Demucs 类模型）与音符转录（如 Basic Pitch / 多乐器转录模型）通常是不同任务。
2. 核实服务价格、音频时长限制、商用许可、数据保留和 API 格式。
3. 编写对应 provider adapter，再配置 Cloudflare Secrets。
4. 增加异步任务轮询、分轨结果展示、MIDI 和 PDF 导出。

不要把 API Token 写进前端 JavaScript、Git 仓库或公开变量。
