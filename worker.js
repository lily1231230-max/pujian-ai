const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = /\\.(mp3|wav|m4a|flac|ogg|aac|aiff?)$/i;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health" && request.method === "GET") {
      return json({ ok: true, service: "pujian-ai-api", engineConfigured: Boolean(env.AI_TRANSCRIPTION_API_URL && env.AI_TRANSCRIPTION_API_TOKEN) });
    }

    if (url.pathname === "/api/transcribe") {
      if (request.method !== "POST") return json({ error: "请使用 POST 请求。" }, 405);
      if (!env.AI_TRANSCRIPTION_API_URL || !env.AI_TRANSCRIPTION_API_TOKEN) {
        return json({
          error: "AI 扒谱引擎尚未配置。当前服务已收到请求，但尚未向任何第三方 AI 服务发送音频。"
        }, 503);
      }

      const length = Number(request.headers.get("content-length") || 0);
      if (length > MAX_AUDIO_BYTES + 1024 * 1024) return json({ error: "音频文件过大，请控制在 25 MB 以内。" }, 413);
      if (!(request.headers.get("content-type") || "").includes("multipart/form-data")) {
        return json({ error: "请求格式错误，请上传音频文件。" }, 400);
      }

      let form;
      try { form = await request.formData(); }
      catch { return json({ error: "无法读取上传内容，请重新选择音频文件。" }, 400); }

      const audio = form.get("audio");
      if (!(audio instanceof File) || !audio.size) return json({ error: "没有收到有效的音频文件。" }, 400);
      if (audio.size > MAX_AUDIO_BYTES) return json({ error: "音频文件超过 25 MB 限制。" }, 413);
      if (!ALLOWED_EXTENSIONS.test(audio.name)) return json({ error: "暂不支持该音频格式。" }, 415);

      const forwarded = new FormData();
      forwarded.set("audio", audio, audio.name);
      forwarded.set("quality", String(form.get("quality") || "standard"));
      forwarded.set("instruments", String(form.get("instruments") || "[]"));

      let upstream;
      try {
        upstream = await fetch(env.AI_TRANSCRIPTION_API_URL, {
          method: "POST",
          headers: { authorization: `Bearer ${env.AI_TRANSCRIPTION_API_TOKEN}` },
          body: forwarded,
        });
      } catch {
        return json({ error: "暂时无法连接 AI 识别服务，请稍后重试。" }, 502);
      }

      const contentType = upstream.headers.get("content-type") || "";
      const body = await upstream.text();
      return new Response(body, {
        status: upstream.status,
        headers: {
          "content-type": contentType.includes("application/json") ? contentType : "application/json; charset=utf-8",
          "cache-control": "no-store",
        },
      });
    }

    return env.ASSETS.fetch(request);
  },
};
