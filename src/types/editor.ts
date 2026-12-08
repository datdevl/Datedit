export type TimelineTool = 'select' | 'razor' | 'trim';

export type TrackKind = 'video' | 'audio' | 'caption';

export interface MediaClip {
  id: string;
  name: string;
  kind: 'video' | 'audio' | 'broll';
  durationSec: number;
  resolution?: string;
  fps?: number;
  thumbnailUrl?: string;
  isDemo: boolean;
}

export interface TimelineItem {
  id: string;
  clipId: string;
  trackId: string;
  kind: TrackKind;
  label: string;
  startSec: number;
  durationSec: number;
  sourceInSec: number;
  volume?: number;
  muted?: boolean;
  waveformSeed?: number[];
  isMarkedCut?: boolean;
}

export interface TimelineTrack {
  id: string;
  name: string;
  kind: TrackKind;
  muted: boolean;
  locked: boolean;
  visible: boolean;
}

export interface CaptionSegment {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
  speaker?: string;
  confidence?: number;
  isDemo: boolean;
}

export interface CaptionStyleConfig {
  fontFamily: string;
  fontSizePx: number;
  fontWeight: '500' | '600' | '700';
  textColor: string;
  highlightColor: string;
  backgroundColor: string;
  backgroundOpacity: number;
  position: 'bottom' | 'center' | 'top';
  uppercase: boolean;
  strokeWidth: number;
}
