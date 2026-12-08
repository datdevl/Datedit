export interface BrowserStyleResult {
  summary: string;
  pacing: string;
  captionTypography: string;
  colorGrade: string;
  audioDynamics: string;
  recommendedStyleId: string;
  confidence: number;
}

export async function analyzeReferenceStyle(
  file: File,
  styles: Array<{ id: string; name: string; description: string }>,
  options: { pacing: boolean; captions: boolean; color: boolean; audio: boolean }
): Promise<BrowserStyleResult> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'metadata';
  try {
    const metadata = new Promise<void>((resolve, reject) => {
      video.addEventListener('loadedmetadata', () => resolve(), { once: true });
      video.addEventListener('error', () => reject(new Error('Không đọc được video tham chiếu.')), { once: true });
    });
    video.src = url;
    await metadata;
    await new Promise<void>((resolve, reject) => {
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return resolve();
      video.addEventListener('loadeddata', () => resolve(), { once: true });
      video.addEventListener('error', () => reject(new Error('Không giải mã được frame video tham chiếu.')), { once: true });
    });
    if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error('Video tham chiếu không có thời lượng hợp lệ.');
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Không khởi tạo được bộ trích xuất khung hình.');
    const count = Math.min(6, Math.max(3, Math.ceil(video.duration / 15)));
    const frames: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const time = Math.min(Math.max(0, video.duration - 0.15), (video.duration * (index + 0.5)) / count);
      if (Math.abs(video.currentTime - time) > 0.03) {
        const seeked = new Promise<void>((resolve, reject) => {
          video.addEventListener('seeked', () => resolve(), { once: true });
          video.addEventListener('error', () => reject(new Error('Không trích xuất được frame video.')), { once: true });
        });
        video.currentTime = time;
        await seeked;
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push(canvas.toDataURL('image/jpeg', 0.62).split(',')[1]);
    }

    const response = await fetch('/api/ai/clone-style', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        frames,
        options,
        styles: styles.map(({ id, name, description }) => ({ id, name, description: description.slice(0, 240) })),
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `AI Clone Style lỗi HTTP ${response.status}.`);
    if (!styles.some((style) => style.id === result.recommendedStyleId)) {
      throw new Error('AI trả về preset không hợp lệ. Hãy chạy phân tích lại.');
    }
    return result as BrowserStyleResult;
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}
