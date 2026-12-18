const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = /\.(mp3|wav|m4a|flac|ogg|aac|aiff?)$/i;
const MIRELO = "https://api.mirelo.ai";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
function apiError(payload, fallback) {
  return payload?.error?.message || payload?.message || fallback;
}
async function mireloFetch(path, env, init = {}) {
  return fetch(MIRELO + path, {
    ...init,
    headers: {
      authorization: `Bearer ${env.MIRELO_API_KEY}`,
      ...(init.headers || {}),
    },
  });
}
async function readJson(response) {
  return response.json().catch(() => ({}));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/health" && request.method === "GET") {
      return json({
        ok: true,
        service: "pujian-ai-api",
        engine: "Mirelo Audio-to-MIDI 2",
        engineConfigured: Boolean(env.MIRELO_API_KEY),
      });
    }

    if (url.pathname === "/api/preflight" && request.method === "GET") {
      if (!env.MIRELO_API_KEY) return json({ error: "尚未配置 Mirelo API Key。" }, 503);
      const durationMs = Number(url.searchParams.get("duration_ms"));
      if (!Number.isInteger(durationMs) || durationMs < 1000 || durationMs > 1800000) {
        return json({ error: "音频时长无效，支持 1 秒至 30 分钟。" }, 400);
      }
      const upstream = await mireloFetch(`/v2/audio-to-midi/v2/preflight?duration_ms=${durationMs}`, env);
      const data = await readJson(upstream);
      return json(upstream.ok ? data : { error: apiError(data, "无法获取本次识别费用。"), details: data.error }, upstream.status);
    }

    if (url.pathname === "/api/transcribe" && request.method === "POST") {
      if (!env.MIRELO_API_KEY) return json({ error: "尚未配置 Mirelo API Key。请先在 Cloudflare Worker Secrets 中添加 MIRELO_API_KEY。" }, 503);
      if (!(request.headers.get("content-type") || "").includes("multipart/form-data")) {
        return json({ error: "请求格式错误，请重新选择音频文件。" }, 400);
      }
      let form;
      try { form = await request.formData(); }
      catch { return json({ error: "无法读取上传内容，请重试。" }, 400); }
      const audio = form.get("audio");
      if (!(audio instanceof File) || !audio.size) return json({ error: "没有收到有效的音频文件。" }, 400);
      if (audio.size > MAX_AUDIO_BYTES) return json({ error: "音频文件超过 25 MB 限制。" }, 413);
      if (!ALLOWED_EXTENSIONS.test(audio.name)) return json({ error: "暂不支持该音频格式。" }, 415);

      // Mirelo V2 asset upload: create an upload ticket, then PUT the bytes to its signed URL.
      const ticketResponse = await mireloFetch("/v2/assets", env, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ filename: audio.name, content_type: audio.type || "audio/mpeg" }),
      });
      const ticket = await readJson(ticketResponse);
      if (!ticketResponse.ok) return json({ error: apiError(ticket, "创建 Mirelo 音频上传任务失败。"), details: ticket.error }, ticketResponse.status);
      const assetId = ticket.asset_id || ticket.id;
      if (!assetId || !ticket.upload_url) return json({ error: "Mirelo 上传凭证缺少 asset_id 或 upload_url，无法继续。" }, 502);

      const uploadResponse = await fetch(ticket.upload_url, {
        method: "PUT",
        headers: ticket.upload_headers || (audio.type ? { "content-type": audio.type } : {}),
        body: audio.stream(),
      });
      if (!uploadResponse.ok) return json({ error: "音频上传到 Mirelo 失败，请重新尝试。" }, 502);

      const idempotencyKey = request.headers.get("Idempotency-Key") || crypto.randomUUID();
      const transcriptionBody = {
        audio: { type: "asset", asset_id: assetId },
        timing: form.get("timing") === "quantized" ? "quantized" : "performance",
        optimize_musicxml: true,
        score_pdfs: true,
      };
      const createResponse = await mireloFetch("/v2/audio-to-midi/v2/jobs", env, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(transcriptionBody),
      });
      const job = await readJson(createResponse);
      if (!createResponse.ok) return json({ error: apiError(job, "Mirelo 未能创建扒谱任务。"), details: job.error }, createResponse.status);
      return json({
        job_id: job.job_id,
        status: job.status || "processing",
        estimated_completion_at: job.estimated_completion_at || null,
        progress_percent: job.progress_percent || 0,
        message: "音频已上传，AI 扒谱任务已创建。",
      }, 202);
    }

    const jobMatch = url.pathname.match(/^\/api\/jobs\/([A-Za-z0-9_-]+)$/);
    if (jobMatch && request.method === "GET") {
      if (!env.MIRELO_API_KEY) return json({ error: "尚未配置 Mirelo API Key。" }, 503);
      const upstream = await mireloFetch(`/v2/audio-to-midi/v2/jobs/${encodeURIComponent(jobMatch[1])}`, env);
      const data = await readJson(upstream);
      return json(upstream.ok ? data : { error: apiError(data, "读取扒谱进度失败。"), details: data.error }, upstream.status);
    }

    return env.ASSETS.fetch(request);
  },
};
