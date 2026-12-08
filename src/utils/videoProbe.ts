import { VideoContainerFormat, VideoSourceMetadata } from '../types/project';

export const SUPPORTED_VIDEO_EXTENSIONS = ['mp4', 'mov', 'mkv', 'avi', 'webm'] as const;

export const SUPPORTED_VIDEO_ACCEPT =
  '.mp4,.mov,.mkv,.avi,.webm,video/mp4,video/quicktime,video/x-matroska,video/x-msvideo,video/webm';

export function detectVideoFormat(fileName: string): VideoContainerFormat {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'mp4') return 'MP4';
  if (ext === 'mov') return 'MOV';
  if (ext === 'mkv') return 'MKV';
  if (ext === 'avi') return 'AVI';
  if (ext === 'webm') return 'WEBM';
  return 'KHÁC';
}

export function isSupportedVideoFile(file: File): boolean {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return (SUPPORTED_VIDEO_EXTENSIONS as readonly string[]).includes(ext);
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function formatDateTimeVi(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export interface ProbedVideoResult {
  metadata: VideoSourceMetadata;
  thumbnailDataUrl: string | null;
  previewObjectUrl: string;
}

/**
 * Đọc metadata thật từ tệp video người dùng chọn bằng trình duyệt.
 * Không giả lập thông số nếu trình duyệt không hỗ trợ giải mã định dạng (ví dụ MKV/AVI).
 */
export async function probeVideoFile(
  file: File,
  windowsPath?: string
): Promise<ProbedVideoResult> {
  const format = detectVideoFormat(file.name);
  const previewObjectUrl = URL.createObjectURL(file);

  const baseMeta: VideoSourceMetadata = {
    fileName: file.name,
    fileSizeBytes: file.size,
    format,
    mimeType: file.type || `video/${format.toLowerCase()}`,
    durationSec: null,
    width: null,
    height: null,
    resolution: null,
    fps: null,
    fpsSource: 'unavailable',
    browserPlayable: false,
    storedInIndexedDb: false,
    windowsPath: windowsPath || file.name,
    lastModified: file.lastModified,
  };

  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    const finish = (meta: VideoSourceMetadata, thumb: string | null) => {
      if (settled) return;
      settled = true;
      video.removeAttribute('src');
      video.load();
      resolve({
        metadata: meta,
        thumbnailDataUrl: thumb,
        previewObjectUrl,
      });
    };

    const timeoutId = window.setTimeout(() => {
      finish(baseMeta, null);
    }, 4500);

    video.onerror = () => {
      window.clearTimeout(timeoutId);
      finish(baseMeta, null);
    };

    video.onloadedmetadata = async () => {
      const durationSec =
        Number.isFinite(video.duration) && video.duration > 0
          ? Number(video.duration.toFixed(2))
          : null;
      const width = video.videoWidth > 0 ? video.videoWidth : null;
      const height = video.videoHeight > 0 ? video.videoHeight : null;
      const resolution = width && height ? `${width}x${height}` : null;

      let thumbnailDataUrl: string | null = null;
      let detectedFps: number | null = null;

      // Capture real video frame for project card thumbnail
      try {
        const seekTarget = durationSec ? Math.min(0.5, durationSec * 0.1) : 0;
        if (seekTarget > 0) {
          video.currentTime = seekTarget;
          await new Promise<void>((resSeek) => {
            const onSeeked = () => {
              video.removeEventListener('seeked', onSeeked);
              resSeek();
            };
            video.addEventListener('seeked', onSeeked);
            window.setTimeout(resSeek, 900);
          });
        }

        if (width && height) {
          const maxW = 640;
          const scale = Math.min(1, maxW / width);
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(width * scale));
          canvas.height = Math.max(1, Math.round(height * scale));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            thumbnailDataUrl = canvas.toDataURL('image/jpeg', 0.8);
          }
        }
      } catch {
        thumbnailDataUrl = null;
      }

      // Attempt genuine FPS detection via MediaStream track settings if browser supports captureStream
      try {
        const videoWithCapture = video as HTMLVideoElement & {
          captureStream?: () => MediaStream;
        };
        if (typeof videoWithCapture.captureStream === 'function') {
          const stream = videoWithCapture.captureStream();
          const track = stream.getVideoTracks()[0];
          const settings = track?.getSettings?.();
          if (settings?.frameRate && Number.isFinite(settings.frameRate) && settings.frameRate > 0) {
            detectedFps = Math.round(settings.frameRate);
          }
          stream.getTracks().forEach((t) => t.stop());
        }
      } catch {
        detectedFps = null;
      }

      window.clearTimeout(timeoutId);
      finish(
        {
          ...baseMeta,
          durationSec,
          width,
          height,
          resolution,
          fps: detectedFps,
          fpsSource: detectedFps ? 'detected' : 'unavailable',
          browserPlayable: Boolean(width && height),
        },
        thumbnailDataUrl
      );
    };

    video.src = previewObjectUrl;
  });
}
