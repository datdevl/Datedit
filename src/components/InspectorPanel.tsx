import { Film, Sliders, Volume2 } from 'lucide-react';
import { EditingStylePreset, SuggestedCutSegment } from '../types/ai';
import { TimelineItem } from '../types/editor';
import { VideoProject } from '../types/project';
import { formatShortDuration } from '../utils/timecode';
import { formatDateTimeVi, formatFileSize } from '../utils/videoProbe';

interface InspectorPanelProps {
  project: VideoProject | null;
  selectedItem: TimelineItem | null;
  activeStyle?: EditingStylePreset;
  suggestedCuts: SuggestedCutSegment[];
  onUpdateItemVolume: (itemId: string, volume: number) => void;
}

export function InspectorPanel({
  project,
  selectedItem,
  activeStyle,
  suggestedCuts,
  onUpdateItemVolume,
}: InspectorPanelProps) {
  if (!project) {
    return (
      <div className="space-y-3 text-xs">
        <div className="pb-3 border-b border-[#262C38]">
          <h2 className="text-sm font-semibold text-white">Thông tin chi tiết</h2>
        </div>
        <p className="text-[#6C7587] leading-relaxed">
          Chưa có dự án nào đang mở. Tạo dự án mới hoặc chọn một dự án trên Dashboard để xem thông số.
        </p>
      </div>
    );
  }

  const selectedCutCount = suggestedCuts.filter((c) => c.selectedForRemoval).length;

  return (
    <div className="space-y-5 text-xs">
      <div className="pb-3 border-b border-[#262C38]">
        <h2 className="text-sm font-semibold text-white">Thông tin chi tiết</h2>
        <p className="mt-0.5 text-[11px] text-[#6C7587] truncate">{project.name}</p>
      </div>

      {/* Project Specs */}
      <section className="space-y-2">
        <h3 className="font-semibold text-[#EDF0F5] flex items-center gap-1.5">
          <Film className="w-3.5 h-3.5 text-[#2F81F7]" />
          <span>Thông số dự án thật</span>
        </h3>
        <dl className="space-y-1.5 text-[#A0A8B8]">
          <div className="flex justify-between gap-2">
            <dt className="text-[#6C7587]">Nền tảng</dt>
            <dd className="text-[#EDF0F5]">{project.platform}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#6C7587]">Tỷ lệ khung hình</dt>
            <dd className="font-mono text-[#EDF0F5]">{project.aspectRatio}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#6C7587]">Độ phân giải</dt>
            <dd className="font-mono text-[#EDF0F5]">
              {project.videoSource.resolution ?? 'Chưa đọc được'}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#6C7587]">FPS</dt>
            <dd className="font-mono text-[#EDF0F5]">
              {project.videoSource.fps ? `${project.videoSource.fps} fps` : 'Chưa đọc được'}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#6C7587]">Dung lượng file</dt>
            <dd className="font-mono text-[#EDF0F5]">
              {formatFileSize(project.videoSource.fileSizeBytes)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#6C7587]">Ngày tạo</dt>
            <dd className="text-[#EDF0F5] text-right">{formatDateTimeVi(project.createdAt)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#6C7587]">AI đánh dấu cắt</dt>
            <dd className="font-mono text-[#F97316]">{selectedCutCount} đoạn</dd>
          </div>
        </dl>
      </section>

      {/* Selected Timeline Item */}
      <section className="pt-4 border-t border-[#262C38] space-y-2.5">
        <h3 className="font-semibold text-[#EDF0F5] flex items-center gap-1.5">
          <Sliders className="w-3.5 h-3.5 text-[#F97316]" />
          <span>Clip đang chọn trên Timeline</span>
        </h3>

        {selectedItem ? (
          <div className="space-y-2.5 bg-[#11141A] border border-[#262C38] rounded-md p-3">
            <p className="font-medium text-white truncate">{selectedItem.label}</p>
            <dl className="space-y-1 text-[11px]">
              <div className="flex justify-between">
                <dt className="text-[#6C7587]">Loại track</dt>
                <dd className="text-[#EDF0F5]">
                  {selectedItem.kind === 'video' ? 'Hình ảnh (Video)' : 'Âm thanh (Audio)'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#6C7587]">Bắt đầu</dt>
                <dd className="font-mono text-[#EDF0F5]">
                  {formatShortDuration(selectedItem.startSec)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#6C7587]">Thời lượng</dt>
                <dd className="font-mono text-[#EDF0F5]">
                  {formatShortDuration(selectedItem.durationSec)}
                </dd>
              </div>
            </dl>

            {selectedItem.kind === 'audio' && typeof selectedItem.volume === 'number' && (
              <div className="pt-2 border-t border-[#262C38]">
                <div className="flex items-center justify-between mb-1">
                  <span className="flex items-center gap-1 text-[#A0A8B8]">
                    <Volume2 className="w-3 h-3" />
                    <span>Âm lượng UI</span>
                  </span>
                  <span className="font-mono text-white">{selectedItem.volume}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={150}
                  value={selectedItem.volume}
                  onChange={(e) => onUpdateItemVolume(selectedItem.id, Number(e.target.value))}
                  className="w-full accent-[#2F81F7]"
                />
              </div>
            )}
          </div>
        ) : (
          <p className="text-[#6C7587]">Nhấp vào một clip trên Timeline để xem thuộc tính.</p>
        )}
      </section>

      {/* Active Style */}
      <section className="pt-4 border-t border-[#262C38] space-y-1.5">
        <h3 className="font-semibold text-[#EDF0F5]">Phong cách đang áp dụng</h3>
        {activeStyle ? (
          <div className="bg-[#11141A] border border-[#262C38] rounded-md p-3">
            <p className="font-medium text-white">{activeStyle.name}</p>
            <p className="mt-1 text-[11px] text-[#A0A8B8]">
              {activeStyle.platform} · {activeStyle.cutInterval}
            </p>
          </div>
        ) : (
          <p className="text-[#6C7587]">Chưa chọn phong cách nào.</p>
        )}
      </section>
    </div>
  );
}
