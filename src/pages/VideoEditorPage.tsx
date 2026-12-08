import {
  Captions,
  Film,
  FolderPlus,
  Grid,
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  Upload,
  Volume2,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { MediaThumbnail } from '../components/MediaThumbnail';
import { TimelinePanel } from '../components/TimelinePanel';
import { ToastLevel } from '../hooks/useToast';
import { desktopBridge } from '../services/bridge';
import { SuggestedCutSegment } from '../types/ai';
import {
  CaptionSegment,
  CaptionStyleConfig,
  MediaClip,
  TimelineItem,
  TimelineTool,
  TimelineTrack,
} from '../types/editor';
import { ScreenId, VideoProject } from '../types/project';
import { formatShortDuration, formatTimecode } from '../utils/timecode';
import { formatFileSize, SUPPORTED_VIDEO_ACCEPT } from '../utils/videoProbe';

interface VideoEditorPageProps {
  project: VideoProject;
  videoObjectUrl: string | null;
  clips: MediaClip[];
  tracks: TimelineTrack[];
  timelineItems: TimelineItem[];
  suggestedCuts: SuggestedCutSegment[];
  captions: CaptionSegment[];
  captionStyle: CaptionStyleConfig;
  playheadSec: number;
  isPlaying: boolean;
  selectedItemId: string | null;
  onTogglePlay: () => void;
  onPlayStateChange: (playing: boolean) => void;
  onSeek: (sec: number) => void;
  onTimeUpdateFromVideo: (sec: number) => void;
  onSelectItem: (id: string) => void;
  onToggleTrackMute: (trackId: string) => void;
  onToggleTrackLock: (trackId: string) => void;
  onToggleTrackVisible: (trackId: string) => void;
  onSplitAtPlayhead: () => void;
  onMoveItem: (itemId: string, startSec: number) => void;
  onTrimItem: (
    itemId: string,
    edge: 'left' | 'right',
    deltaSec: number,
    original: Pick<TimelineItem, 'startSec' | 'durationSec' | 'sourceInSec'>
  ) => void;
  onRelinkVideoFile: (file: File) => Promise<void>;
  onNavigate: (screen: ScreenId) => void;
  onNotify: (title: string, message: string, level?: ToastLevel) => void;
}

export function VideoEditorPage({
  project,
  videoObjectUrl,
  clips,
  tracks,
  timelineItems,
  suggestedCuts,
  captions,
  captionStyle,
  playheadSec,
  isPlaying,
  selectedItemId,
  onTogglePlay,
  onPlayStateChange,
  onSeek,
  onTimeUpdateFromVideo,
  onSelectItem,
  onToggleTrackMute,
  onToggleTrackLock,
  onToggleTrackVisible,
  onSplitAtPlayhead,
  onMoveItem,
  onTrimItem,
  onRelinkVideoFile,
  onNavigate,
  onNotify,
}: VideoEditorPageProps) {
  const [activeTool, setActiveTool] = useState<TimelineTool>('select');
  const [zoom, setZoom] = useState(1);
  const [showSafeZone, setShowSafeZone] = useState(true);
  const [showCaptionsOverlay, setShowCaptionsOverlay] = useState(true);
  const [clipFilter, setClipFilter] = useState<'all' | 'video' | 'audio'>('all');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const relinkInputRef = useRef<HTMLInputElement | null>(null);

  const fps = project.videoSource.fps ?? 30;
  const canPlayRealVideo = Boolean(videoObjectUrl && (project.videoSource.browserPlayable || project.videoSource.previewPath));
  const primaryVideoItems = timelineItems
    .filter((item) => item.kind === 'video' && item.trackId === 'track-v1')
    .sort((a, b) => a.startSec - b.startSec);
  const activeTimelineVideo = primaryVideoItems.find(
    (item) => playheadSec >= item.startSec && playheadSec < item.startSec + item.durationSec
  );
  const sourceTimeForPlayhead = activeTimelineVideo
    ? activeTimelineVideo.sourceInSec + (playheadSec - activeTimelineVideo.startSec)
    : 0;
  const activeTimelineAudio = timelineItems.find(
    (item) => item.kind === 'audio' && playheadSec >= item.startSec && playheadSec < item.startSec + item.durationSec
  );
  const activeAudioTrack = activeTimelineAudio
    ? tracks.find((track) => track.id === activeTimelineAudio.trackId)
    : undefined;
  const sourceAudioTime = activeTimelineAudio
    ? activeTimelineAudio.sourceInSec + (playheadSec - activeTimelineAudio.startSec)
    : 0;
  const audioIsMuted = !activeTimelineAudio || Boolean(activeAudioTrack?.muted) || activeAudioTrack?.visible === false;
  const audioVolume = Math.max(0, Math.min(1, (activeTimelineAudio?.volume ?? 100) / 100));

  const totalDurationSec = Math.max(
    project.videoSource.durationSec ?? 0,
    ...timelineItems.map((i) => i.startSec + i.durationSec),
    10
  );

  // Sync play/pause state with the timeline-mapped source position.
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !canPlayRealVideo) return;
    if (isPlaying) {
      el.play().catch(() => onPlayStateChange(false));
    } else {
      el.pause();
    }
  }, [isPlaying, canPlayRealVideo, onPlayStateChange]);

  // Timeline time and source-file time differ after splits, trims and AI cuts.
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !canPlayRealVideo) return;
    if (!activeTimelineVideo) {
      if (isPlaying) {
        const next = primaryVideoItems.find((item) => item.startSec >= playheadSec);
        if (next) onSeek(next.startSec);
        else onPlayStateChange(false);
      }
      return;
    }
    if (Math.abs(el.currentTime - sourceTimeForPlayhead) > 0.25) {
      el.currentTime = sourceTimeForPlayhead;
    }
  }, [playheadSec, canPlayRealVideo, timelineItems, isPlaying, activeTimelineVideo, sourceTimeForPlayhead, onSeek, onPlayStateChange]);

  // Use a separate audio element so track mute/volume and audio trims are respected.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !canPlayRealVideo) return;
    audio.muted = audioIsMuted;
    audio.volume = audioVolume;
    if (activeTimelineAudio && Math.abs(audio.currentTime - sourceAudioTime) > 0.35) {
      audio.currentTime = sourceAudioTime;
    }
    if (isPlaying && activeTimelineAudio && !audioIsMuted) {
      audio.play().catch(() => undefined);
    } else {
      audio.pause();
    }
  }, [playheadSec, canPlayRealVideo, isPlaying, activeTimelineAudio, sourceAudioTime, audioIsMuted, audioVolume, videoObjectUrl]);

  const handlePreviewTimeUpdate = (sourceSec: number) => {
    const item = primaryVideoItems.find(
      (entry) => playheadSec >= entry.startSec && playheadSec < entry.startSec + entry.durationSec
    );
    if (!item) return;
    const elapsed = sourceSec - item.sourceInSec;
    if (elapsed >= item.durationSec - 0.04) {
      const next = primaryVideoItems.find(
        (entry) => entry.startSec >= item.startSec + item.durationSec - 0.04
      );
      if (next) onSeek(next.startSec);
      else onPlayStateChange(false);
      return;
    }
    if (elapsed >= 0) {
      onTimeUpdateFromVideo(item.startSec + elapsed);
    }
  };

  const activeCaption = captions.find(
    (c) => playheadSec >= c.startSec && playheadSec <= c.endSec
  );

  const filteredClips = clips.filter((clip) => {
    if (clipFilter === 'all') return true;
    if (clipFilter === 'video') return clip.kind === 'video' || clip.kind === 'broll';
    return clip.kind === 'audio';
  });

  const handleImportMedia = async () => {
    const res = await desktopBridge.pickVideoFile();
    if (!res.ok) {
      onNotify('Nhập thêm media — Chưa triển khai', res.message, 'warning');
    }
  };

  const handleRelinkChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await onRelinkVideoFile(file);
    }
    e.target.value = '';
  };

  const aspectContainerClass =
    project.aspectRatio === '9:16'
      ? 'aspect-[9/16] h-[340px]'
      : project.aspectRatio === '4:5'
        ? 'aspect-[4/5] h-[330px]'
        : project.aspectRatio === '1:1'
          ? 'aspect-square h-[320px]'
          : 'aspect-video w-full max-w-[600px]';

  return (
    <div className="flex flex-col gap-4 h-full min-h-[640px]">
      {/* Upper Workspace: Clip Bin (Left) + Video Preview Monitor (Center/Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0">
        {/* Clip Bin */}
        <section
          aria-label="Danh sách clip"
          className="lg:col-span-4 flex flex-col bg-[#15181F] border border-[#262C38] rounded-lg overflow-hidden min-h-[280px]"
        >
          <div className="px-3.5 py-2.5 bg-[#181C24] border-b border-[#262C38] flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold text-white">Danh sách Clip</h2>
              <p className="text-[11px] text-[#6C7587]">
                {clips.length} tệp nguồn · {formatFileSize(project.videoSource.fileSizeBytes)}
              </p>
            </div>
            <button
              type="button"
              onClick={handleImportMedia}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-[#212630] hover:bg-[#2A303D] border border-[#333B4A] rounded transition-colors whitespace-nowrap"
            >
              <FolderPlus className="w-3.5 h-3.5 text-[#2F81F7]" />
              <span>Thêm Media</span>
            </button>
          </div>

          {/* Filter Tabs */}
          <div className="px-3 py-2 border-b border-[#262C38] flex items-center gap-1">
            {(['all', 'video', 'audio'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => setClipFilter(kind)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                  clipFilter === kind
                    ? 'bg-[#212630] text-white'
                    : 'text-[#A0A8B8] hover:text-white'
                }`}
              >
                {kind === 'all' ? 'Tất cả' : kind === 'video' ? 'Video' : 'Âm thanh'}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {filteredClips.map((clip) => (
              <button
                key={clip.id}
                type="button"
                onClick={() => {
                  const matchedItem = timelineItems.find((i) => i.clipId === clip.id);
                  if (matchedItem) {
                    onSelectItem(matchedItem.id);
                    onSeek(matchedItem.startSec);
                  }
                }}
                className="w-full flex items-center gap-3 p-2 rounded-md bg-[#11141A] hover:bg-[#1C2029] border border-[#262C38] text-left transition-colors"
              >
                <div className="w-16 h-10 rounded overflow-hidden bg-[#0E1014] shrink-0 flex items-center justify-center">
                  {clip.kind === 'audio' ? (
                    <Volume2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <MediaThumbnail
                      src={clip.thumbnailUrl}
                      alt={clip.name}
                      className="w-full h-full"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-[#EDF0F5] truncate">{clip.name}</p>
                  <p className="mt-0.5 text-[11px] font-mono text-[#6C7587]">
                    {clip.durationSec > 0 ? formatShortDuration(clip.durationSec) : 'Chưa rõ'}
                    {clip.resolution ? ` · ${clip.resolution}` : ''}
                  </p>
                </div>
              </button>
            ))}
          </div>

          {/* Quick AI Shortcut Bar */}
          <div className="p-3 border-t border-[#262C38] bg-[#13161D] flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#A0A8B8]">Cắt khoảng lặng & từ đệm</span>
            <button
              type="button"
              onClick={() => onNavigate('ai-editing')}
              className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#F97316] hover:bg-[#F97316]/10 border border-[#F97316]/40 rounded transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Mở AI Editing</span>
            </button>
          </div>
        </section>

        {/* Video Preview Monitor */}
        <section
          aria-label="Khung xem trước video"
          className="lg:col-span-8 flex flex-col bg-[#15181F] border border-[#262C38] rounded-lg overflow-hidden"
        >
          {/* Preview Header */}
          <div className="px-3.5 py-2.5 bg-[#181C24] border-b border-[#262C38] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[#A0A8B8]">
              <Film className="w-3.5 h-3.5 text-[#2F81F7]" />
              <span className="font-semibold text-white">Xem trước video</span>
              <span className="text-[#6C7587]">·</span>
              <span className="font-mono">
                {project.aspectRatio} ·{' '}
                {project.videoSource.resolution ?? project.videoSource.format}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => relinkInputRef.current?.click()}
                className="flex items-center gap-1 px-2.5 py-1 text-xs rounded border bg-transparent border-[#262C38] text-[#A0A8B8] hover:text-white hover:border-[#333B4A] transition-colors"
              >
                <Upload className="w-3 h-3" />
                <span>Gắn lại video</span>
              </button>
              <input
                ref={relinkInputRef}
                type="file"
                accept={SUPPORTED_VIDEO_ACCEPT}
                onChange={handleRelinkChange}
                className="sr-only"
              />

              <button
                type="button"
                onClick={() => setShowSafeZone((v) => !v)}
                className={`flex items-center gap-1 px-2.5 py-1 text-xs rounded border transition-colors ${
                  showSafeZone
                    ? 'bg-[#212630] border-[#333B4A] text-white'
                    : 'bg-transparent border-[#262C38] text-[#6C7587] hover:text-[#A0A8B8]'
                }`}
              >
                <Grid className="w-3 h-3" />
                <span>Khung an toàn</span>
              </button>
              <button
                type="button"
                onClick={() => setShowCaptionsOverlay((v) => !v)}
                className={`flex items-center gap-1 px-2.5 py-1 text-xs rounded border transition-colors ${
                  showCaptionsOverlay
                    ? 'bg-[#212630] border-[#333B4A] text-white'
                    : 'bg-transparent border-[#262C38] text-[#6C7587] hover:text-[#A0A8B8]'
                }`}
              >
                <Captions className="w-3 h-3" />
                <span>Phụ đề</span>
              </button>
            </div>
          </div>

          {/* Monitor Canvas */}
          <div className="flex-1 bg-[#0B0D11] flex items-center justify-center p-4 min-h-[260px]">
            <div
              className={`relative ${aspectContainerClass} bg-black rounded overflow-hidden border border-[#262C38] flex items-center justify-center`}
            >
              {canPlayRealVideo && videoObjectUrl ? (
                <video
                  ref={videoRef}
                  src={videoObjectUrl}
                  playsInline
                  muted
                  onTimeUpdate={(e) => handlePreviewTimeUpdate(e.currentTarget.currentTime)}
                  onEnded={() => onPlayStateChange(false)}
                  className="w-full h-full object-contain bg-black"
                />
              ) : (
                <div className="p-5 text-center space-y-2.5 max-w-sm">
                  <Film className="w-7 h-7 text-[#F97316] mx-auto" />
                  <p className="text-xs font-medium text-[#EDF0F5]">
                    {!videoObjectUrl
                      ? 'Không tìm thấy luồng video trong IndexedDB cho dự án này'
                      : `Trình duyệt không hỗ trợ phát trực tiếp định dạng ${project.videoSource.format}`}
                  </p>
                  <p className="text-[11px] text-[#6C7587] leading-relaxed">
                    {!videoObjectUrl
                      ? 'File có thể vượt quá giới hạn bộ nhớ trình duyệt. Nhấn "Gắn lại video" để chọn lại tệp nguồn.'
                      : 'Metadata tệp vẫn được lưu đầy đủ; giải mã khung hình MKV/AVI sẽ chạy qua FFmpeg trên bản desktop Windows.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => relinkInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#2F81F7] hover:bg-[#256EDB] rounded transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Chọn lại tệp video</span>
                  </button>
                </div>
              )}

              {videoObjectUrl && (
                <audio
                  ref={audioRef}
                  src={videoObjectUrl}
                  preload="auto"
                  className="hidden"
                />
              )}

              {/* Safe Zone Guides */}
              {showSafeZone && (
                <div className="pointer-events-none absolute inset-4 border border-dashed border-white/25 rounded-sm" />
              )}

              {/* Subtitle Overlay */}
              {showCaptionsOverlay && activeCaption && (
                <div
                  className={`pointer-events-none absolute inset-x-4 flex justify-center ${
                    captionStyle.position === 'top'
                      ? 'top-5'
                      : captionStyle.position === 'center'
                        ? 'top-1/2 -translate-y-1/2'
                        : 'bottom-5'
                  }`}
                >
                  <div
                    style={{
                      fontFamily: captionStyle.fontFamily,
                      fontSize: `${Math.max(13, Math.round(captionStyle.fontSizePx * 0.65))}px`,
                      fontWeight: captionStyle.fontWeight,
                      color: captionStyle.textColor,
                      backgroundColor: `rgba(14, 16, 20, ${captionStyle.backgroundOpacity / 100})`,
                    }}
                    className={`px-3 py-1.5 rounded text-center leading-snug max-w-[90%] ${
                      captionStyle.uppercase ? 'uppercase' : ''
                    }`}
                  >
                    {activeCaption.text}
                  </div>
                </div>
              )}

              <span className="absolute top-2 left-2 text-[10px] font-mono bg-black/75 text-[#A0A8B8] px-2 py-0.5 rounded">
                {canPlayRealVideo ? 'VIDEO THẬT' : project.videoSource.format} ·{' '}
                {formatTimecode(playheadSec, fps)}
              </span>
            </div>
          </div>

          {/* Transport & Duration Bar */}
          <div className="px-4 py-2.5 bg-[#181C24] border-t border-[#262C38] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-mono">
              <span className="text-[#F97316] font-semibold">
                {formatTimecode(playheadSec, fps)}
              </span>
              <span className="text-[#6C7587]">/</span>
              <span className="text-[#A0A8B8]">
                {formatTimecode(totalDurationSec, fps)}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSeek(0)}
                aria-label="Về đầu timeline"
                className="p-2 rounded bg-[#11141A] hover:bg-[#232834] text-[#A0A8B8] hover:text-white border border-[#262C38] transition-colors"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onSeek(Math.max(0, playheadSec - 5))}
                className="px-2.5 py-1.5 rounded bg-[#11141A] hover:bg-[#232834] text-xs font-mono text-[#A0A8B8] hover:text-white border border-[#262C38] transition-colors"
              >
                -5s
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Tạm dừng' : 'Phát video'}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded bg-[#2F81F7] hover:bg-[#256EDB] text-xs font-semibold text-white transition-colors"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'Tạm dừng' : 'Phát'}</span>
              </button>
              <button
                type="button"
                onClick={() => onSeek(Math.min(totalDurationSec, playheadSec + 5))}
                className="px-2.5 py-1.5 rounded bg-[#11141A] hover:bg-[#232834] text-xs font-mono text-[#A0A8B8] hover:text-white border border-[#262C38] transition-colors"
              >
                +5s
              </button>
              <button
                type="button"
                onClick={() => onSeek(totalDurationSec)}
                aria-label="Tới cuối timeline"
                className="p-2 rounded bg-[#11141A] hover:bg-[#232834] text-[#A0A8B8] hover:text-white border border-[#262C38] transition-colors"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs text-[#A0A8B8]">
              <Maximize2 className="w-3.5 h-3.5 text-[#6C7587]" />
              <span>
                Thời lượng:{' '}
                {project.videoSource.durationSec !== null
                  ? formatShortDuration(project.videoSource.durationSec)
                  : 'Chưa đọc được'}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Bottom NLE Timeline */}
      <TimelinePanel
        tracks={tracks}
        items={timelineItems}
        suggestedCuts={suggestedCuts}
        playheadSec={playheadSec}
        totalDurationSec={totalDurationSec}
        fps={fps}
        zoom={zoom}
        activeTool={activeTool}
        selectedItemId={selectedItemId}
        onSeek={onSeek}
        onSelectTool={setActiveTool}
        onZoomChange={setZoom}
        onSelectItem={onSelectItem}
        onToggleTrackMute={onToggleTrackMute}
        onToggleTrackLock={onToggleTrackLock}
        onToggleTrackVisible={onToggleTrackVisible}
        onSplitAtPlayhead={onSplitAtPlayhead}
        onMoveItem={onMoveItem}
        onTrimItem={onTrimItem}
      />
    </div>
  );
}
