import { TargetPlatform } from './project';

export type CutReason = 'silence' | 'filler' | 'retake' | 'pacing';

export interface TranscriptWord {
  id: string;
  word: string;
  startSec: number;
  endSec: number;
  isFiller: boolean;
}

export interface TranscriptLine {
  id: string;
  speaker: string;
  startSec: number;
  endSec: number;
  text: string;
  words: TranscriptWord[];
}

export interface SuggestedCutSegment {
  id: string;
  reason: CutReason;
  label: string;
  detail: string;
  startSec: number;
  endSec: number;
  selectedForRemoval: boolean;
  isDemo: boolean;
}

export interface EditingStylePreset {
  id: string;
  index: number;
  name: string;
  platform: TargetPlatform;
  pacing: string;
  cutInterval: string;
  captionPreset: string;
  colorTone: string;
  audioProfile: string;
  description: string;
  previewAccent: 'blue' | 'orange';
}

export interface CloneStyleDraft {
  referenceVideoPath: string;
  referenceFileName: string;
  analyzePacing: boolean;
  analyzeCaptionTypography: boolean;
  analyzeColorGrade: boolean;
  analyzeAudioDynamics: boolean;
  excludeOriginalContent: boolean;
}
