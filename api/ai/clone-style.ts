type RequestBody = {
  frames?: string[];
  options?: { pacing?: boolean; captions?: boolean; color?: boolean; audio?: boolean };
  styles?: Array<{ id: string; name: string; description: string }>;
};
type Request = { method?: string; headers?: Record<string, string | string[] | undefined>; body?: RequestBody };
type Response = {
  status: (code: number) => Response;
  json: (value: unknown) => void;
  setHeader: (name: string, value: string) => void;
};

const requestHistory = new Map<string, number[]>();
export const config = { maxDuration: 60, api: { bodyParser: { sizeLimit: '4mb' } } };

export default async function handler(req: Request, res: Response) {
  res.setHeader('Cache-Control', 'no-store');
  const forwarded = req.headers?.['x-forwarded-for'];
  const clientIp = (Array.isArray(forwarded) ? forwarded[0] : forwarded || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const recent = (requestHistory.get(clientIp) || []).filter((timestamp) => now - timestamp < 600_000);
  if (recent.length >= 20) return res.status(429).json({ error: 'Bạn đã gửi quá nhiều yêu cầu AI. Vui lòng đợi 10 phút rồi thử lại.' });
  recent.push(now);
  requestHistory.set(clientIp, recent);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Chỉ hỗ trợ POST.' });
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: 'Máy chủ chưa cấu hình GEMINI_API_KEY trong Vercel.' });
  const frames = req.body?.frames;
  const styles = req.body?.styles;
  if (!Array.isArray(frames) || frames.length < 2 || frames.length > 6 || frames.some((frame) => typeof frame !== 'string' || frame.length > 700_000)) {
    return res.status(400).json({ error: 'Cần gửi từ 2 đến 6 khung hình JPEG hợp lệ.' });
  }
  if (!Array.isArray(styles) || styles.length === 0) return res.status(400).json({ error: 'Thiếu danh sách preset để đối chiếu.' });

  const options = req.body?.options || {};
  const styleList = styles.map((style) => `${style.id}: ${style.name} — ${style.description}`).join('\n');
  const prompt = `Analyze these frames from a reference video. Do not identify people or infer sensitive traits. Only analyze editing style, not the source content. Return JSON with fields summary, pacing, captionTypography, colorGrade, audioDynamics, recommendedStyleId, confidence (0..1). Selected analysis: pacing=${Boolean(options.pacing)}, captions=${Boolean(options.captions)}, color=${Boolean(options.color)}, audio=${Boolean(options.audio)}. For audioDynamics, state that still frames cannot reveal actual sound and provide only visible editing clues if any. Choose exactly one recommendedStyleId from this preset list:\n${styleList}\nBe specific, concise, and do not claim to have measured cuts or audio from still frames.`;
  try {
    const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          role: 'user',
          parts: [
            { text: prompt },
            ...frames.map((data) => ({ inline_data: { mime_type: 'image/jpeg', data } })),
          ],
        }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
      }),
    });
    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) return res.status(upstream.status === 429 ? 429 : 502).json({ error: payload?.error?.message || `Gemini HTTP ${upstream.status}` });
    const text = payload?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text || '').join('');
    if (!text) return res.status(502).json({ error: 'Gemini không trả về kết quả phân tích.' });
    const result = JSON.parse(text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim());
    const allowed = new Set(styles.map((style) => style.id));
    if (!allowed.has(result.recommendedStyleId)) return res.status(502).json({ error: 'AI không chọn được preset hợp lệ.' });
    return res.status(200).json({
      summary: String(result.summary || ''),
      pacing: String(result.pacing || ''),
      captionTypography: String(result.captionTypography || ''),
      colorGrade: String(result.colorGrade || ''),
      audioDynamics: String(result.audioDynamics || 'Không thể xác định âm thanh chỉ từ khung hình tĩnh.'),
      recommendedStyleId: result.recommendedStyleId,
      confidence: Math.max(0, Math.min(1, Number(result.confidence) || 0)),
    });
  } catch (error) {
    return res.status(502).json({ error: error instanceof Error ? error.message : 'Không thể phân tích video tham chiếu.' });
  }
}
