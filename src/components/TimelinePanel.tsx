import {
  Eye,
  EyeOff,
  Lock,
  MousePointer2,
  Scissors,
  SlidersHorizontal,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import React, { useRef } from 'react';
import { SuggestedCutSegment } from '../types/ai';
import { TimelineItem, TimelineTool, TimelineTrack } from '../types/editor';
import { formatShortDuration, formatTimecode } from '../utils/timecode';

interface TimelinePanelProps {
  tracks: TimelineTrack[];
  items: TimelineItem[];
  suggestedCuts: SuggestedCutSegment[];
  playheadSec: number;
  totalDurationSec: number;
  fps: number;
  zoom: number;
  activeTool: TimelineTool;
  selectedItemId: string | null;
  onSeek: (sec: number) => void;
  onSelectTool: (tool: TimelineTool) => void;
  onZoomChange: (zoom: number) => void;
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
}

export function TimelinePanel({
  tracks,
  items,
  suggestedCuts,
  playheadSec,
  totalDurationSec,
  fps,
  zoom,
  activeTool,
  selectedItemId,
  onSeek,
  onSelectTool,
  onZoomChange,
  onSelectItem,
  onToggleTrackMute,
  onToggleTrackLock,
  onToggleTrackVisible,
  onSplitAtPlayhead,
  onMoveItem,
  onTrimItem,
}: TimelinePanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    itemId: string;
    pointerId: number;
    startX: number;
    startSec: number;
  } | null>(null);

  const trimRef = useRef<{
    itemId: string;
    pointerId: number;
    startX: number;
    edge: 'left' | 'right';
    original: Pick<TimelineItem, 'startSec' | 'durationSec' | 'sourceInSec'>;
  } | null>(null);
  const pxPerSec = 10 * zoom;
  const timelineWidthPx = Math.max(760, Math.ceil(totalDurationSec * pxPerSec) + 80);

  const handleRulerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, e.clientX - rect.left);
    const sec = Math.min(totalDurationSec, x / pxPerSec);
    onSeek(sec);
  };

  const tickStepSec = zoom >= 2 ? 5 : zoom >= 1.2 ? 10 : 15;
  const ticks: number[] = [];
  for (let s = 0; s <= totalDurationSec; s += tickStepSec) {
    ticks.push(s);
  }

  return (
    <section
      aria-label="Timeline dựng video"
      className="flex flex-col bg-[#13161D] border border-[#262C38] rounded-lg overflow-hidden"
    >
      {/* Timeline Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 bg-[#181C24] border-b border-[#262C38]">
        <div className="flex items-center gap-1.5">
          <div className="flex items-center bg-[#11141A] border border-[#262C38] rounded-md p-0.5">
            <button
              type="button"
              onClick={() => onSelectTool('select')}
              title="Công cụ Chọn (V)"
              className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                activeTool === 'select'
                  ? 'bg-[#2F81F7] text-white'
                  : 'text-[#A0A8B8] hover:text-[#EDF0F5]'
              }`}
            >
              <MousePointer2 className="w-3.5 h-3.5" />
              <span>Chọn</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectTool('razor')}
              title="Công cụ Cắt (C)"
              className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                activeTool === 'razor'
                  ? 'bg-[#F97316] text-white'
                  : 'text-[#A0A8B8] hover:text-[#EDF0F5]'
              }`}
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Dao cắt</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectTool('trim')}
              title="Điều chỉnh biên (T)"
              className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                activeTool === 'trim'
                  ? 'bg-[#2F81F7] text-white'
                  : 'text-[#A0A8B8] hover:text-[#EDF0F5]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Cắt biên</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onSplitAtPlayhead}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#EDF0F5] bg-[#212630] hover:bg-[#2A303D] border border-[#333B4A] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Scissors className="w-3.5 h-3.5 text-[#F97316]" />
            <span>Tách tại Playhead</span>
          </button>
        </div>

        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-2 text-xs text-[#A0A8B8] font-mono">
            <span className="text-[#F97316] font-medium">{formatTimecode(playheadSec, fps)}</span>
            <span className="text-[#6C7587]">/</span>
            <span>{formatTimecode(totalDurationSec, fps)}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onZoomChange(Math.max(0.5, Number((zoom - 0.25).toFixed(2))))}
              aria-label="Thu nhỏ timeline"
              className="p-1.5 rounded bg-[#11141A] border border-[#262C38] text-[#A0A8B8] hover:text-[#EDF0F5] transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="w-11 text-center text-xs font-mono text-[#A0A8B8]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => onZoomChange(Math.min(3, Number((zoom + 0.25).toFixed(2))))}
              aria-label="Phóng to timeline"
              className="p-1.5 rounded bg-[#11141A] border border-[#262C38] text-[#A0A8B8] hover:text-[#EDF0F5] transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Tracks + Scrollable Timeline Area */}
      <div className="flex min-h-[232px] max-h-[280px]">
        {/* Track Header Column */}
        <div className="w-44 sm:w-52 shrink-0 bg-[#161A22] border-r border-[#262C38] flex flex-col">
          <div className="h-7 px-3 flex items-center border-b border-[#262C38] text-[11px] font-medium text-[#6C7587]">
            Track (Demo)
          </div>
          {tracks.map((track) => (
            <div
              key={track.id}
              className="h-12 px-2.5 flex items-center justify-between gap-2 border-b border-[#262C38]/70 last:border-b-0"
            >
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#EDF0F5] truncate">{track.name}</p>
                <p className="text-[10px] text-[#6C7587]">
                  {track.kind === 'video' ? 'Hình ảnh' : 'Âm thanh'}
                </p>
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                {track.kind === 'video' ? (
                  <button
                    type="button"
                    onClick={() => onToggleTrackVisible(track.id)}
                    aria-label={track.visible ? 'Ẩn track' : 'Hiện track'}
                    className={`p-1 rounded transition-colors ${
                      track.visible ? 'text-[#A0A8B8] hover:text-white' : 'text-[#F97316]'
                    }`}
                  >
                    {track.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onToggleTrackMute(track.id)}
                    aria-label={track.muted ? 'Bật tiếng track' : 'Tắt tiếng track'}
                    className={`p-1 rounded transition-colors ${
                      track.muted ? 'text-[#F97316]' : 'text-[#A0A8B8] hover:text-white'
                    }`}
                  >
                    {track.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onToggleTrackLock(track.id)}
                  aria-label={track.locked ? 'Mở khóa track' : 'Khóa track'}
                  className={`p-1 rounded transition-colors ${
                    track.locked ? 'text-[#F97316]' : 'text-[#6C7587] hover:text-[#EDF0F5]'
                  }`}
                >
                  {track.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Scrollable Ruler + Lanes */}
        <div ref={scrollRef} className="flex-1 overflow-x-auto overflow-y-hidden bg-[#101319]">
          <div className="relative" style={{ width: `${timelineWidthPx}px` }}>
            {/* Time Ruler */}
            <div
              onClick={handleRulerClick}
              role="slider"
              aria-label="Thước thời gian"
              aria-valuemin={0}
              aria-valuemax={totalDurationSec}
              aria-valuenow={Math.round(playheadSec)}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') onSeek(Math.min(totalDurationSec, playheadSec + 1));
                if (e.key === 'ArrowLeft') onSeek(Math.max(0, playheadSec - 1));
              }}
              className="relative h-7 border-b border-[#262C38] bg-[#151922] cursor-pointer select-none"
            >
              {ticks.map((sec) => (
                <div
                  key={sec}
                  style={{ left: `${sec * pxPerSec}px` }}
                  className="absolute top-0 bottom-0 flex flex-col justify-between"
                >
                  <span className="pl-1 pt-0.5 text-[10px] font-mono text-[#6C7587]">
                    {formatShortDuration(sec)}
                  </span>
                  <div className="w-px h-2 bg-[#333B4A]" />
                </div>
              ))}

              {/* AI Suggested Cut Markers on Ruler */}
              {suggestedCuts
                .filter((cut) => cut.selectedForRemoval)
                .map((cut) => (
                  <div
                    key={cut.id}
                    title={`Đề xuất cắt: ${cut.label}`}
                    style={{
                      left: `${cut.startSec * pxPerSec}px`,
                      width: `${Math.max(4, (cut.endSec - cut.startSec) * pxPerSec)}px`,
                    }}
                    className="absolute bottom-0 h-1.5 bg-[#F97316]/85"
                  />
                ))}
            </div>

            {/* Track Lanes */}
            {tracks.map((track) => {
              const trackItems = items.filter((item) => item.trackId === track.id);
              return (
                <div
                  key={track.id}
                  onClick={(e) => {
                    if (e.target === e.currentTarget) {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const x = Math.max(0, e.clientX - rect.left);
                      onSeek(Math.min(totalDurationSec, x / pxPerSec));
                    }
                  }}
                  className={`relative h-12 border-b border-[#262C38]/60 last:border-b-0 ${
                    track.locked ? 'opacity-65' : ''
                  }`}
                >
                  {trackItems.map((item) => {
                    const isSelected = item.id === selectedItemId;
                    const leftPx = item.startSec * pxPerSec;
                    const widthPx = Math.max(24, item.durationSec * pxPerSec);
                    const isVideo = item.kind === 'video';
                    const baseBg = isVideo
                      ? 'bg-[#1D3557] border-[#2F81F7]/65'
                      : 'bg-[#182E2B] border-emerald-500/50';

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onPointerDown={(e) => {
                          if (e.button !== 0 || activeTool !== 'select' || track.locked) return;
                          e.stopPropagation();
                          onSelectItem(item.id);
                          dragRef.current = {
                            itemId: item.id,
                            pointerId: e.pointerId,
                            startX: e.clientX,
                            startSec: item.startSec,
                          };
                          e.currentTarget.setPointerCapture(e.pointerId);
                        }}
                        onPointerMove={(e) => {
                          const trim = trimRef.current;
                          if (trim && trim.pointerId === e.pointerId && trim.itemId === item.id) {
                            const deltaSec = (e.clientX - trim.startX) / pxPerSec;
                            onTrimItem(item.id, trim.edge, deltaSec, trim.original);
                            return;
                          }

                          const drag = dragRef.current;
                          if (!drag || drag.pointerId !== e.pointerId || drag.itemId !== item.id) return;
                          const deltaSec = (e.clientX - drag.startX) / pxPerSec;
                          onMoveItem(item.id, Math.max(0, drag.startSec + deltaSec));
                        }}
                        onPointerUp={(e) => {
                          if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;
                          if (trimRef.current?.pointerId === e.pointerId) trimRef.current = null;
                        }}
                        onPointerCancel={() => {
                          dragRef.current = null;
                          trimRef.current = null;
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectItem(item.id);
                        }}
                        style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                        className={`absolute top-1.5 bottom-1.5 rounded border text-left px-2 overflow-hidden touch-none cursor-grab active:cursor-grabbing transition-colors ${baseBg} ${
                          isSelected ? 'ring-1 ring-[#F97316] border-[#F97316]' : 'hover:brightness-110'
                        }`}
                      >
                        {activeTool === 'trim' && !track.locked && (
                          <>
                            <div
                              title="Kéo để cắt đầu clip"
                              onPointerDown={(e) => {
                                if (e.button !== 0) return;
                                e.preventDefault();
                                e.stopPropagation();
                                onSelectItem(item.id);
                                dragRef.current = null;
                                trimRef.current = {
                                  itemId: item.id,
                                  pointerId: e.pointerId,
                                  startX: e.clientX,
                                  edge: 'left',
                                  original: {
                                    startSec: item.startSec,
                                    durationSec: item.durationSec,
                                    sourceInSec: item.sourceInSec,
                                  },
                                };
                                e.currentTarget.parentElement?.setPointerCapture(e.pointerId);
                              }}
                              className="absolute left-0 top-0 bottom-0 z-20 w-2 cursor-ew-resize bg-[#F97316] opacity-80 hover:opacity-100"
                            />
                            <div
                              title="Kéo để cắt cuối clip"
                              onPointerDown={(e) => {
                                if (e.button !== 0) return;
                                e.preventDefault();
                                e.stopPropagation();
                                onSelectItem(item.id);
                                dragRef.current = null;
                                trimRef.current = {
                                  itemId: item.id,
                                  pointerId: e.pointerId,
                                  startX: e.clientX,
                                  edge: 'right',
                                  original: {
                                    startSec: item.startSec,
                                    durationSec: item.durationSec,
                                    sourceInSec: item.sourceInSec,
                                  },
                                };
                                e.currentTarget.parentElement?.setPointerCapture(e.pointerId);
                              }}
                              className="absolute right-0 top-0 bottom-0 z-20 w-2 cursor-ew-resize bg-[#F97316] opacity-80 hover:opacity-100"
                            />
                          </>
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-[#EDF0F5] truncate">
                            {item.label}
                          </span>
                          <span className="text-[10px] font-mono text-[#A0A8B8] shrink-0">
                            {formatShortDuration(item.durationSec)}
                          </span>
                        </div>
                        {item.waveformSeed && (
                          <div className="mt-1 flex items-end gap-[2px] h-3.5 opacity-80">
                            {item.waveformSeed.map((v, idx) => (
                              <span
                                key={idx}
                                style={{ height: `${Math.max(20, v)}%` }}
                                className="flex-1 bg-emerald-400/70 rounded-t-[1px]"
                              />
                            ))}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}

            {/* Playhead Needle */}
            <div
              style={{ left: `${playheadSec * pxPerSec}px` }}
              className="pointer-events-none absolute top-0 bottom-0 z-20 w-px bg-[#F97316]"
            >
              <div className=" -translate-x-1/2 w-2.5 h-3 bg-[#F97316] rounded-b-sm" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
