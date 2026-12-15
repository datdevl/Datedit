import { CaptionSegment, CaptionStyleConfig, TimelineItem, TimelineTrack } from '../types/editor';
import { ExportQuality } from '../types/settings';

export interface BrowserExportOptions {
  videoUrl: string;
  fileName: string;
  resolution: '1280x720' | '1920x1080' | '3840x2160';
  fps: 24 | 30 | 60;
  quality: ExportQuality;
  timelineItems: TimelineItem[];
  tracks: TimelineTrack[];
  captions: CaptionSegment[];
  captionStyle: CaptionStyleConfig;
  burnCaptions: boolean;
  onProgress?: (message: string) => void;
}

function waitFor(target: EventTarget, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onReady = () => { cleanup(); resolve(); };
    const onError = () => { cleanup(); reject(new Error('Không thể đọc video nguồn trong trình duyệt.')); };
    const cleanup = () => {
      target.removeEventListener(event, onReady);
      target.removeEventListener('error', onError);
    };
    target.addEventListener(event, onReady, { once: true });
    target.addEventListener('error', onError, { once: true });
  });
}

function drawCaption(
  ctx: CanvasRenderingContext2D,
  captions: CaptionSegment[],
  style: CaptionStyleConfig,
  time: number,
  width: number,
  height: number
) {
  const caption = captions.find((item) => time >= item.startSec && time <= item.endSec);
  if (!caption?.text.trim()) return;
  const fontSize = Math.max(18, Math.round(style.fontSizePx * (width / 1920)));
  const displayText = style.uppercase ? caption.text.toLocaleUpperCase() : caption.text;
  ctx.save();
  ctx.font = `${style.fontWeight} ${fontSize}px ${style.fontFamily}, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines: string[] = [];
  const words = displayText.split(/\s+/);
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width > width * 0.84 && line) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) lines.push(line);
  const lineHeight = fontSize * 1.25;
  const blockHeight = lines.length * lineHeight;
  const centerY = style.position === 'top' ? height * 0.16 + blockHeight / 2
    : style.position === 'center' ? height / 2
    : height * 0.84 - blockHeight / 2;
  const paddingX = fontSize * 0.55;
  const paddingY = fontSize * 0.2;
  lines.forEach((text, index) => {
    const y = centerY - blockHeight / 2 + lineHeight * (index + 0.5);
    const measured = ctx.measureText(text).width;
    if (style.backgroundOpacity > 0) {
      ctx.globalAlpha = Math.max(0, Math.min(1, style.backgroundOpacity));
      ctx.fillStyle = style.backgroundColor;
      ctx.fillRect(width / 2 - measured / 2 - paddingX, y - lineHeight / 2 - paddingY, measured + paddingX * 2, lineHeight + paddingY * 2);
      ctx.globalAlpha = 1;
    }
    ctx.lineWidth = Math.max(0, style.strokeWidth);
    ctx.strokeStyle = 'rgba(0,0,0,.9)';
    ctx.fillStyle = style.textColor;
    if (style.strokeWidth > 0) ctx.strokeText(text, width / 2, y, width * 0.9);
    ctx.fillText(text, width / 2, y, width * 0.9);
  });
  ctx.restore();
}

export async function exportTimelineInBrowser(options: BrowserExportOptions): Promise<void> {
  if (!options.videoUrl) throw new Error('Không tìm thấy video nguồn. Hãy mở lại dự án và import video.');
  if (!('MediaRecorder' in window) || !HTMLCanvasElement.prototype.captureStream) {
    throw new Error('Trình duyệt này không hỗ trợ MediaRecorder/canvas capture. Hãy dùng Chrome hoặc Edge mới nhất.');
  }

  const [width, height] = options.resolution.split('x').map(Number);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không khởi tạo được Canvas renderer.');

  const video = document.createElement('video');
  video.preload = 'auto';
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  const metadataReady = waitFor(video, 'loadedmetadata');
  video.src = options.videoUrl;
  await metadataReady;
  if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error('Video nguồn không có thời lượng hợp lệ.');

  const videoSegments = options.timelineItems
    .filter((item) => item.kind === 'video' && item.trackId === 'track-v1' && options.tracks.find((track) => track.id === item.trackId)?.visible !== false)
    .sort((a, b) => a.startSec - b.startSec);
  if (!videoSegments.length) throw new Error('Timeline không có clip video đang hiển thị.');

  const mimeCandidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mimeType = mimeCandidates.find((type) => MediaRecorder.isTypeSupported(type));
  if (!mimeType) throw new Error('Trình duyệt không có bộ mã hóa WebM được hỗ trợ. Hãy cập nhật Chrome/Edge.');

  const stream = canvas.captureStream(options.fps);
  let audioContext: AudioContext | null = null;
  let audioGain: GainNode | null = null;
  try {
    audioContext = new AudioContext();
    const source = audioContext.createMediaElementSource(video);
    audioGain = audioContext.createGain();
    const destination = audioContext.createMediaStreamDestination();
    source.connect(audioGain);
    audioGain.connect(destination);
    destination.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
    await audioContext.resume();
  } catch {
    // Fall back to the media element's own audio output when Web Audio is unavailable.
    audioContext = null;
    audioGain = null;
  }

  const chunks: BlobPart[] = [];
  const bitrateByResolution = width >= 3840
    ? { draft: 10_000_000, balanced: 16_000_000, high: 25_000_000, master: 40_000_000 }
    : width >= 1920
      ? { draft: 4_000_000, balanced: 8_000_000, high: 12_000_000, master: 18_000_000 }
      : { draft: 2_000_000, balanced: 3_500_000, high: 5_500_000, master: 8_000_000 };
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrateByResolution[options.quality] });
  const finished = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => reject(new Error('MediaRecorder gặp lỗi trong quá trình render.'));
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });

  const drawFrame = (timelineTime: number) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
      const drawWidth = video.videoWidth * scale;
      const drawHeight = video.videoHeight * scale;
      ctx.drawImage(video, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
    }
    if (options.burnCaptions) drawCaption(ctx, options.captions, options.captionStyle, timelineTime, width, height);
  };

  const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  let timelineCursor = 0;
  let lastProgress = -1;
  const applyAudioAt = (timelineTime: number) => {
    const audioItem = options.timelineItems.find((item) =>
      item.kind === 'audio' &&
      item.clipId === activeVideoClipId &&
      timelineTime >= item.startSec &&
      timelineTime < item.startSec + item.durationSec
    );
    const audioTrack = audioItem
      ? options.tracks.find((track) => track.id === audioItem.trackId)
      : undefined;
    const muted = !audioItem || Boolean(audioItem.muted || audioTrack?.muted);
    const volume = muted ? 0 : Math.max(0, Math.min(1, (audioItem?.volume ?? 100) / 100));
    if (audioGain) audioGain.gain.setTargetAtTime(volume, audioContext?.currentTime ?? 0, 0.015);
    else {
      video.muted = muted;
      video.volume = volume;
    }
  };
  let activeVideoClipId = '';
  recorder.start(500);
  try {
    for (const segment of videoSegments) {
      if (segment.durationSec <= 0 || segment.sourceInSec < 0 || segment.sourceInSec + segment.durationSec > video.duration + 0.1) {
        throw new Error(`Đoạn video "${segment.label}" có thời gian nguồn không hợp lệ.`);
      }
      if (segment.startSec < timelineCursor - 0.02) {
        throw new Error('Các clip video đang chồng thời gian. Bản xuất web hiện chưa hỗ trợ compositing nhiều clip cùng lúc; hãy sắp xếp chúng nối tiếp trên track V1.');
      }
      activeVideoClipId = segment.clipId;
      const gap = Math.max(0, segment.startSec - timelineCursor);
      if (gap > 0) {
        video.pause();
        const gapStart = performance.now();
        while ((performance.now() - gapStart) / 1000 < gap) {
          drawFrame(timelineCursor + (performance.now() - gapStart) / 1000);
          await frame();
        }
        timelineCursor += gap;
      }

      if (Math.abs(video.currentTime - segment.sourceInSec) > 0.02) {
        const seekComplete = waitFor(video, 'seeked');
        video.currentTime = segment.sourceInSec;
        await seekComplete;
      }
      const sourceStart = segment.sourceInSec;
      const segmentTimelineStart = segment.startSec;
      const started = performance.now();
      applyAudioAt(segmentTimelineStart);
      await video.play();
      while (video.currentTime < sourceStart + segment.durationSec && !video.ended) {
        const elapsed = Math.min(segment.durationSec, (performance.now() - started) / 1000);
        const timelineTime = segmentTimelineStart + elapsed;
        applyAudioAt(timelineTime);
        drawFrame(timelineTime);
        const progress = Math.floor(((timelineCursor + elapsed) / Math.max(1, videoSegments[videoSegments.length - 1].startSec + videoSegments[videoSegments.length - 1].durationSec)) * 100);
        if (progress !== lastProgress) {
          lastProgress = progress;
          options.onProgress?.(`Đang render video trong trình duyệt: ${progress}%`);
        }
        await frame();
      }
      video.pause();
      timelineCursor += segment.durationSec;
    }
  } catch (error) {
    if (recorder.state !== 'inactive') recorder.stop();
    await finished.catch(() => undefined);
    video.pause();
    video.removeAttribute('src');
    video.load();
    stream.getTracks().forEach((track) => track.stop());
    await audioContext?.close().catch(() => undefined);
    throw error;
  }

  recorder.stop();
  const blob = await finished;
  if (!blob.size) throw new Error('Renderer không tạo được dữ liệu video.');
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${options.fileName.replace(/\.(mp4|mov|mkv|webm)$/i, '') || 'datedit-export'}.webm`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  video.pause();
  video.removeAttribute('src');
  video.load();
  stream.getTracks().forEach((track) => track.stop());
  await audioContext?.close().catch(() => undefined);
}
