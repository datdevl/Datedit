export type AiProviderId = 'openai' | 'gemini' | 'anthropic' | 'local-ollama';

export type ComputeDevice = 'auto' | 'cuda-gpu' | 'cpu';

export type ExportFormat = 'mp4' | 'mov' | 'mkv';
export type ExportResolution = '1280x720' | '1920x1080' | '3840x2160';
export type ExportQuality = 'draft' | 'balanced' | 'high' | 'master';

export interface ExportConfig {
  format: ExportFormat;
  resolution: ExportResolution;
  fps: 24 | 30 | 60;
  quality: ExportQuality;
  outputDirectory: string;
  fileName: string;
  burnCaptions: boolean;
  hardwareEncoder: 'nvenc' | 'x264';
}

export interface AppSettings {
  aiProvider: AiProviderId;
  apiKeyAlias: string;
  ffmpegPath: string;
  ffprobePath: string;
  whisperxModel: 'small' | 'medium' | 'large-v3';
  computeDevice: ComputeDevice;
  language: 'vi' | 'en';
  dataDirectory: string;
  autoSaveIntervalSec: number;
}
