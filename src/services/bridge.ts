
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { VideoSourceMetadata } from '../types/project';
import { SuggestedCutSegment, TranscriptLine } from '../types/ai';
import { AppSettings } from '../types/settings';

export interface BridgeResponse<T = undefined> {
  ok: boolean;
  status: 'implemented' | 'not_implemented' | 'error' | 'cancelled';
  message: string;
  data?: T;
}


export interface ExportTimelineRequest {
  inputPath: string;
  outputDirectory: string;
  fileName: string;
  format: 'mp4' | 'mov' | 'mkv';
  resolution: '1280x720' | '1920x1080' | '3840x2160';
  fps: 24 | 30 | 60;
  quality: 'draft' | 'balanced' | 'high' | 'master';
  hardwareEncoder: 'nvenc' | 'x264';
  segments: Array<{ sourceInSec: number; durationSec: number; startSec: number }>;
  audioSegments: Array<{ sourceInSec: number; durationSec: number; startSec: number; volume: number; muted: boolean }>;
  burnCaptions: boolean;
  captions: Array<{ startSec: number; endSec: number; text: string }>;
}
export interface ExportTimelineResult {
  outputPath: string;
  fileSizeBytes: number;
  encoderUsed: string;
  warning: string | null;
}


export interface AiAnalysisRequest {
  inputPath: string;
  model: AppSettings['whisperxModel'];
  language: AppSettings['language'];
  computeDevice: AppSettings['computeDevice'];
}

export interface AiAnalysisResult {
  transcript: TranscriptLine[];
  suggestedCuts: SuggestedCutSegment[];
  warnings: string[];
}

export interface SystemCapabilities {
  runtime: 'browser-preview' | 'tauri-windows-x64';
  tauriConnected: boolean;
  pythonSidecarConnected: boolean;
  ffmpegAvailable: boolean;
  whisperxAvailable: boolean;
}

export interface BinaryCheck {
  available: boolean;
  path: string | null;
  version: string | null;
}

export interface FfmpegDiagnostics {
  ffmpeg: BinaryCheck;
  ffprobe: BinaryCheck;
  nvencEncoderListed: boolean;
  nvencMessage: string;
}

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' &&
    Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);
}

export const desktopBridge = {
  getCapabilities(): SystemCapabilities {
    const isTauri = isTauriRuntime();

    return {
      runtime: isTauri ? 'tauri-windows-x64' : 'browser-preview',
      tauriConnected: isTauri,
      pythonSidecarConnected: false,
      ffmpegAvailable: false,
      whisperxAvailable: false,
    };
  },

  async pickVideoFile(): Promise<BridgeResponse<{ path: string; name: string }>> {
    if (!isTauriRuntime()) {
      return {
        ok: false,
        status: 'not_implemented',
        message: 'Chọn video bằng hộp thoại Windows chỉ khả dụng trong Datedit Desktop.',
      };
    }

    try {
      const selected = await open({
        multiple: false,
        directory: false,
        title: 'Chọn video nguồn cho Datedit',
        filters: [
          {
            name: 'Video',
            extensions: ['mp4', 'mov', 'mkv', 'avi', 'webm'],
          },
        ],
      });

      if (!selected || Array.isArray(selected)) {
        return {
          ok: false,
          status: 'cancelled',
          message: 'Bạn đã hủy chọn video.',
        };
      }

      const name = selected.split(/[\\/]/).pop() || 'video';

      return {
        ok: true,
        status: 'implemented',
        message: 'Đã chọn video.',
        data: { path: selected, name },
      };
    } catch (error) {
      return {
        ok: false,
        status: 'error',
        message: `Không thể mở hộp thoại chọn video: ${String(error)}`,
      };
    }
  },

  async pickDirectory(purpose = 'Chọn thư mục'): Promise<BridgeResponse<{ path: string }>> {
    if (!isTauriRuntime()) {
      return {
        ok: false,
        status: 'not_implemented',
        message: 'Chọn thư mục Windows chỉ khả dụng trong Datedit Desktop.',
      };
    }

    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: purpose,
      });

      if (!selected || Array.isArray(selected)) {
        return {
          ok: false,
          status: 'cancelled',
          message: 'Bạn đã hủy chọn thư mục.',
        };
      }

      return {
        ok: true,
        status: 'implemented',
        message: 'Đã chọn thư mục.',
        data: { path: selected },
      };
    } catch (error) {
      return {
        ok: false,
        status: 'error',
        message: `Không thể chọn thư mục: ${String(error)}`,
      };
    }
  },

  async installWhisperX(): Promise<BridgeResponse<{ message: string }>> {
    if (!isTauriRuntime()) {
      return { ok: false, status: 'not_implemented', message: 'Cài WhisperX chỉ khả dụng trong Datedit Desktop.' };
    }
    try {
      const message = await invoke<string>('install_whisperx');
      return { ok: true, status: 'implemented', message, data: { message } };
    } catch (error) {
      return { ok: false, status: 'error', message: String(error) };
    }
  },

  async createPreviewProxy(inputPath: string, projectId: string): Promise<BridgeResponse<{ path: string }>> {
    if (!isTauriRuntime()) {
      return { ok: false, status: 'not_implemented', message: 'Tạo preview proxy chỉ khả dụng trong Datedit Desktop.' };
    }
    try {
      const path = await invoke<string>('create_preview_proxy', { inputPath, projectId });
      return { ok: true, status: 'implemented', message: 'Đã tạo preview video.', data: { path } };
    } catch (error) {
      return { ok: false, status: 'error', message: String(error) };
    }
  },

  async probeVideoPath(path: string): Promise<BridgeResponse<VideoSourceMetadata>> {
    if (!isTauriRuntime()) {
      return {
        ok: false,
        status: 'not_implemented',
        message: 'FFprobe theo đường dẫn Windows chỉ khả dụng trong Datedit Desktop.',
      };
    }

    try {
      const data = await invoke<VideoSourceMetadata>('probe_video_path', { path });

      return {
        ok: true,
        status: 'implemented',
        message: 'Đã đọc metadata video bằng FFprobe.',
        data,
      };
    } catch (error) {
      return {
        ok: false,
        status: 'error',
        message: `FFprobe không thể đọc video: ${String(error)}`,
      };
    }
  },

  async openProjectFile(): Promise<BridgeResponse<{ projectId: string }>> {
    return {
      ok: false,
      status: 'not_implemented',
      message: 'Chức năng mở tệp dự án .datedit chưa được triển khai.',
    };
  },

  async runAiAnalysis(request: AiAnalysisRequest): Promise<BridgeResponse<AiAnalysisResult>> {
    if (!isTauriRuntime()) {
      return { ok: false, status: 'not_implemented', message: 'WhisperX cục bộ chỉ chạy trong Datedit Desktop.' };
    }
    try {
      const data = await invoke<AiAnalysisResult>('analyze_video_audio', { request });
      return { ok: true, status: 'implemented', message: 'WhisperX đã phân tích video.', data };
    } catch (error) {
      return { ok: false, status: 'error', message: String(error) };
    }
  },

  async cloneStyleFromReference(_referencePath: string): Promise<BridgeResponse> {
    return {
      ok: false,
      status: 'not_implemented',
      message: 'Clone Style chưa được kết nối với Python backend.',
    };
  },

  async exportTimeline(request: ExportTimelineRequest): Promise<BridgeResponse<ExportTimelineResult>> {
    if (!isTauriRuntime()) return { ok: false, status: 'not_implemented', message: 'Xuất video thật chỉ khả dụng trong Datedit Desktop.' };
    try {
      const data = await invoke<ExportTimelineResult>('export_timeline', { request });
      return { ok: true, status: 'implemented', message: 'Đã xuất video thành công.', data };
    } catch (error) {
      return { ok: false, status: 'error', message: String(error) };
    }
  },

  async startFfmpegExport(_projectId: string): Promise<BridgeResponse> {
    return { ok: false, status: 'not_implemented', message: 'Hãy gọi exportTimeline với cấu hình và các đoạn clip từ Timeline.' };
  },

  async verifyBinaryPaths(): Promise<BridgeResponse<FfmpegDiagnostics>> {
    if (!isTauriRuntime()) {
      return {
        ok: false,
        status: 'not_implemented',
        message: 'Chức năng kiểm tra FFmpeg chỉ hoạt động trong Datedit Desktop.',
      };
    }

    try {
      const data = await invoke<FfmpegDiagnostics>('verify_binary_paths');
      const ok = data.ffmpeg.available && data.ffprobe.available;

      return {
        ok,
        status: 'implemented',
        message: ok
          ? 'Đã kết nối FFmpeg và FFprobe.'
          : 'Chưa tìm thấy đầy đủ FFmpeg và FFprobe trong Windows PATH.',
        data,
      };
    } catch (error) {
      return {
        ok: false,
        status: 'error',
        message: `Không thể kiểm tra công cụ video: ${String(error)}`,
      };
    }
  },

  async saveApiKeySecurely(_provider: string): Promise<BridgeResponse> {
    return {
      ok: false,
      status: 'not_implemented',
      message: 'Lưu API key vào Windows Credential Manager chưa được triển khai.',
    };
  },
};
