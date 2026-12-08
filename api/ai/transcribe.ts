type ApiRequest = {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: { audioBase64?: string; language?: string };
};
type ApiResponse = {
  status: (code: number) => ApiResponse;
  json: (value: unknown) => void;
  setHeader: (name: string, value: string) => void;
};

const requestHistory = new Map<string, number[]>();

export const config = {
  maxDuration: 60,
  api: {
    bodyParser: {
      sizeLimit: '4mb',
    },
  },
};

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  const forwarded = req.headers?.['x-forwarded-for'];
  const clientIp = (Array.isArray(forwarded) ? forwarded[0] : forwarded || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const recent = (requestHistory.get(clientIp) || []).filter((timestamp) => now - timestamp < 600_000);
  if (recent.length >= 50) return res.status(429).json({ error: 'Bạn đã gửi quá nhiều yêu cầu AI. Vui lòng đợi 10 phút rồi thử lại.' });
  recent.push(now);
  requestHistory.set(clientIp, recent);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Chỉ hỗ trợ POST.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: 'Máy chủ chưa cấu hình GEMINI_API_KEY. Hãy thêm biến môi trường GEMINI_API_KEY trong Vercel Project Settings → Environment Variables rồi redeploy.',
    });
  }

  const audioBase64 = req.body?.audioBase64;
  if (typeof audioBase64 !== 'string' || !audioBase64.length) {
    return res.status(400).json({ error: 'Thiếu dữ liệu audioBase64.' });
  }
  if (audioBase64.length > 3_600_000) {
    return res.status(413).json({ error: 'Đoạn âm thanh vượt giới hạn. Hãy giảm độ dài chunk.' });
  }

  const language = String(req.body?.language || 'vi').slice(0, 24);
  const prompt = `Transcribe this audio in language ${language === 'vi' ? 'Vietnamese' : language}. Return only valid JSON, no markdown, with this exact schema: {"segments":[{"startSec":0.0,"endSec":2.4,"text":"spoken phrase","words":[{"word":"spoken word","startSec":0.0,"endSec":0.3}]}]}. Timestamps must be seconds relative to the beginning of this audio chunk. Split speech into short natural phrases, preserve original language, punctuation and all spoken words. Include word-level timestamps when reasonably identifiable. Do not invent speech. Return {"segments":[]} for silence.`;

  try {
    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            role: 'user',
            parts: [
              { text: prompt },
              { inline_data: { mime_type: 'audio/wav', data: audioBase64 } },
            ],
          }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
          },
        }),
      }
    );

    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const message = result?.error?.message || `Gemini API trả về HTTP ${upstream.status}.`;
      return res.status(upstream.status === 429 ? 429 : 502).json({ error: message });
    }

    const text = result?.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => part.text || '')
      .join('');
    if (typeof text !== 'string' || !text.trim()) {
      return res.status(502).json({ error: 'Gemini không trả về transcript.' });
    }

    const parsed = JSON.parse(text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim());
    const segments = Array.isArray(parsed.segments) ? parsed.segments : [];
    const clean = segments.map((segment: any) => ({
      startSec: Math.max(0, Number(segment.startSec) || 0),
      endSec: Math.max(0, Number(segment.endSec) || 0),
      text: String(segment.text || '').slice(0, 2000),
      words: Array.isArray(segment.words) ? segment.words.map((word: any) => ({
        word: String(word.word || '').slice(0, 80),
        startSec: Math.max(0, Number(word.startSec) || 0),
        endSec: Math.max(0, Number(word.endSec) || 0),
      })).filter((word: any) => word.word && word.endSec >= word.startSec) : [],
    })).filter((segment: any) => segment.text && segment.endSec > segment.startSec);

    return res.status(200).json({ segments: clean });
  } catch (error) {
    return res.status(502).json({
      error: error instanceof Error ? error.message : 'Không thể kết nối Gemini API.',
    });
  }
}
