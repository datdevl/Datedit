import type { TimelineItem, TimelineTrack, CaptionSegment, CaptionStyleConfig } from './editor';
import type { SuggestedCutSegment, TranscriptLine } from './ai';
export type ScreenId =
  | 'dashboard'
  | 'new-project'
  | 'editor'
  | 'ai-editing'
  | 'captions'
  | 'styles'
  | 'export'
  | 'settings';

export type AspectRatio = '16:9' | '9:16' | '1:1' | '4:5';

export type TargetPlatform = 'YouTube' | 'TikTok' | 'Reels' | 'Shorts';

export type ProjectStatus = 'ready' | 'draft' | 'needs-source';

export type VideoContainerFormat = 'MP4' | 'MOV' | 'MKV' | 'AVI' | 'WEBM' | 'KHÁC';

export interface VideoSourceMetadata {
  fileName: string;
  fileSizeBytes: number;
  format: VideoContainerFormat;
  mimeType: string;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  resolution: string | null;
  fps: number | null;
  fpsSource: 'detected' | 'unavailable';
  browserPlayable: boolean;
  storedInIndexedDb: boolean;
  windowsPath: string;
  previewPath?: string;
  lastModified: number;
}

export interface VideoProject {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  videoSource: VideoSourceMetadata;
  platform: TargetPlatform;
  aspectRatio: AspectRatio;
  saveDirectory: string;
  status: ProjectStatus;
   thumbnailDataUrl: string | null;
  appliedStyleId?: string;
  captionStyle?: CaptionStyleConfig;
  aiState?: {
    transcript: TranscriptLine[];
    suggestedCuts: SuggestedCutSegment[];
    captions: CaptionSegment[];
  };

  // Trạng thái dựng phim được lưu cùng dự án
  editorState?: {
    timelineItems: TimelineItem[];
    tracks: TimelineTrack[];
    selectedItemId: string | null;
    playheadSec: number;
  };
}

export interface NewProjectInput {
  name: string;
  platform: TargetPlatform;
  aspectRatio: AspectRatio;
  saveDirectory: string;
  videoSource: VideoSourceMetadata;
  thumbnailDataUrl: string | null;
  rawFile?: File;
  videoPath?: string;
}