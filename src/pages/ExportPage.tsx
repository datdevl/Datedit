import { AlertTriangle, Download, Folder, HardDrive } from 'lucide-react';
import { useState } from 'react';
import { ToastLevel } from '../hooks/useToast';
import { desktopBridge } from '../services/bridge';
import { VideoProject } from '../types/project';
import { CaptionSegment, TimelineItem, TimelineTrack } from '../types/editor';
import {
  ExportConfig,
  ExportFormat,
  ExportQuality,
  ExportResolution,
} from '../types/settings';
import { formatShortDuration } from '../utils/timecode';

interface ExportPageProps {
  project: VideoProject;
  captions: CaptionSegment[];
  timelineItems: TimelineItem[];
  tracks: TimelineTrack[];
  exportConfig: ExportConfig;
  onUpdateConfig: (patch: Partial<ExportConfig>) => void;
  onNotify: (title: string, message: string, level?: ToastLevel) => void;
}

export function ExportPage({
  project,
  captions,
  timelineItems,
  tracks,
  exportConfig,
  onUpdateConfig,
  onNotify,
}: ExportPageProps) {
  const [renderState, setRenderState] = useState<'idle' | 'rendering' | 'success' | 'error'>('idle');
  const [statusMessage, setStatusMessage] = useState<string>(
    'Sẵn sàng xuất các đoạn video trên Timeline bằng FFmpeg.'
  );

  const handleBrowseOutput = async () => {
    const res = await desktopBridge.pickDirectory('export-output');
    if (res.ok && res.data) onUpdateConfig({ outputDirectory: res.data.path });
    else if (res.status !== 'cancelled') onNotify('Không chọn được thư mục xuất', res.message, 'warning');
  };

  const handleStartExport = async () => {
    const inputPath = project.videoSource.windowsPath;
    if (!inputPath) {
      setRenderState('error');
      setStatusMessage('Dự án chưa có đường dẫn video Windows. Hãy tạo dự án bằng hộp thoại Import của Datedit Desktop.');
      return;
    }
    if (!exportConfig.outputDirectory.trim() || !exportConfig.fileName.trim()) {
      setRenderState('error');
      setStatusMessage('Hãy nhập tên tệp và thư mục xuất hợp lệ.');
      return;
    }
    const videoItems = timelineItems
      .filter((item) => item.kind === 'video' && item.trackId === 'track-v1' && tracks.find((track) => track.id === item.trackId)?.visible !== false)
      .sort((a, b) => a.startSec - b.startSec);
    const expectedClipId = `clip-${project.id}`;
    if (videoItems.some((item) => item.clipId !== expectedClipId)) {
      setRenderState('error');
      setStatusMessage('Hiện chỉ hỗ trợ các đoạn cắt từ cùng một video nguồn. Hãy bỏ clip nguồn khác khỏi Timeline.');
      return;
    }
    if (videoItems.length === 0) {
      setRenderState('error');
      setStatusMessage('Track video chính đang trống hoặc bị ẩn. Hãy thêm clip hoặc bật lại track trước khi xuất.');
      return;
    }
    const segments = videoItems.map((item) => ({
      sourceInSec: item.sourceInSec,
      durationSec: item.durationSec,
      startSec: item.startSec,
    }));
    if (segments.some((segment) => segment.durationSec <= 0)) {
      setRenderState('error');
      setStatusMessage('Timeline không có đoạn video hợp lệ để xuất.');
      return;
    }
    setRenderState('rendering');
    setStatusMessage('FFmpeg đang dựng các đoạn Timeline. Thời gian xử lý phụ thuộc độ dài và độ phân giải video.');
    const res = await desktopBridge.exportTimeline({
      inputPath,
      outputDirectory: exportConfig.outputDirectory.trim(),
      fileName: exportConfig.fileName.trim(),
      format: exportConfig.format,
      resolution: exportConfig.resolution,
      fps: exportConfig.fps,
      quality: exportConfig.quality,
      hardwareEncoder: exportConfig.hardwareEncoder,
      burnCaptions: exportConfig.burnCaptions,
      audioSegments: timelineItems
        .filter((item) => item.kind === 'audio')
        .map((item) => ({
          sourceInSec: item.sourceInSec,
          durationSec: item.durationSec,
          startSec: item.startSec,
          volume: item.volume ?? 100,
          muted: tracks.find((track) => track.id === item.trackId)?.muted ?? false,
        })),
      captions: captions.map((caption) => ({ startSec: caption.startSec, endSec: caption.endSec, text: caption.text })),
      segments,
    });
    if (!res.ok || !res.data) {
      setRenderState('error');
      setStatusMessage(res.message);
      onNotify('Xuất video thất bại', res.message, 'error');
      return;
    }
    setRenderState('success');
    const sizeMb = (res.data.fileSizeBytes / (1024 * 1024)).toFixed(1);
    const message = `Đã xuất ${res.data.outputPath} · ${sizeMb} MB · Encoder: ${res.data.encoderUsed}.`;
    setStatusMessage(res.data.warning ? `${message} ${res.data.warning}` : message);
    onNotify('Xuất video thành công', message, 'info');
  };

  const projectDurationSec = project.videoSource.durationSec ?? 0;

  const estimatedSizeMb = Math.round(
    projectDurationSec *
      (exportConfig.quality === 'master'
        ? 4.2
        : exportConfig.quality === 'high'
          ? 2.4
          : exportConfig.quality === 'balanced'
            ? 1.5
            : 0.8) *
      (exportConfig.resolution === '3840x2160'
        ? 2.2
        : exportConfig.resolution === '1920x1080'
          ? 1
          : 0.55)
  );

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="pb-5 border-b border-[#262C38]">
        <h1 className="text-xl font-bold text-white">Xuất video (Export)</h1>
        <p className="mt-1 text-sm text-[#A0A8B8]">
          Cấu hình định dạng, độ phân giải, FPS, chất lượng và thư mục xuất cho dự án{' '}
          <span className="text-white font-medium">{project.name}</span>.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Export Settings Form */}
        <section className="lg:col-span-7 bg-[#15181F] border border-[#262C38] rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">Thông số đầu ra</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#A0A8B8] mb-1.5">Tên file đầu ra</label>
              <input
                type="text"
                value={exportConfig.fileName}
                onChange={(e) => onUpdateConfig({ fileName: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5] focus:outline-none focus:border-[#2F81F7]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#A0A8B8] mb-1.5">Định dạng</label>
              <select
                value={exportConfig.format}
                onChange={(e) => onUpdateConfig({ format: e.target.value as ExportFormat })}
                className="w-full px-3 py-2 text-xs font-mono bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5]"
              >
                <option value="mp4">MP4 (H.264 / AAC — Phổ biến nhất)</option>
                <option value="mov">MOV (QuickTime / ProRes)</option>
                <option value="mkv">MKV (Matroska)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-[#A0A8B8] mb-1.5">Độ phân giải</label>
              <select
                value={exportConfig.resolution}
                onChange={(e) =>
                  onUpdateConfig({ resolution: e.target.value as ExportResolution })
                }
                className="w-full px-3 py-2 text-xs font-mono bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5]"
              >
                <option value="1280x720">720p HD (1280×720)</option>
                <option value="1920x1080">1080p Full HD (1920×1080)</option>
                <option value="3840x2160">4K UHD (3840×2160)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#A0A8B8] mb-1.5">FPS</label>
              <select
                value={exportConfig.fps}
                onChange={(e) => onUpdateConfig({ fps: Number(e.target.value) as 24 | 30 | 60 })}
                className="w-full px-3 py-2 text-xs font-mono bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5]"
              >
                <option value={24}>24 fps</option>
                <option value={30}>30 fps</option>
                <option value={60}>60 fps</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#A0A8B8] mb-1.5">Chất lượng</label>
              <select
                value={exportConfig.quality}
                onChange={(e) => onUpdateConfig({ quality: e.target.value as ExportQuality })}
                className="w-full px-3 py-2 text-xs bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5]"
              >
                <option value="draft">Nháp (CRF 26)</option>
                <option value="balanced">Cân bằng (CRF 21)</option>
                <option value="high">Cao (CRF 18)</option>
                <option value="master">Master (CRF 14)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#A0A8B8] mb-1.5">Bộ mã hóa phần cứng</label>
              <select
                value={exportConfig.hardwareEncoder}
                onChange={(e) =>
                  onUpdateConfig({ hardwareEncoder: e.target.value as 'nvenc' | 'x264' })
                }
                className="w-full px-3 py-2 text-xs bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5]"
              >
                <option value="nvenc">GPU NVIDIA NVENC (Khuyên dùng Windows)</option>
                <option value="x264">CPU libx264 (Tương thích cao)</option>
              </select>
            </div>

            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-xs text-[#EDF0F5] cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportConfig.burnCaptions}
                  onChange={(e) => onUpdateConfig({ burnCaptions: e.target.checked })}
                  className="accent-[#2F81F7]"
                />
                <span>Ghi cứng phụ đề vào video (Hardsub)</span>
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#A0A8B8] mb-1.5">Thư mục xuất trên Windows</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={exportConfig.outputDirectory}
                onChange={(e) => onUpdateConfig({ outputDirectory: e.target.value })}
                className="flex-1 px-3 py-2 text-xs font-mono bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5]"
              />
              <button
                type="button"
                onClick={handleBrowseOutput}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#EDF0F5] bg-[#212630] hover:bg-[#2A303D] border border-[#333B4A] rounded-md transition-colors whitespace-nowrap"
              >
                <Folder className="w-3.5 h-3.5" />
                <span>Duyệt (Tauri)</span>
              </button>
            </div>
          </div>
        </section>

        {/* Right: Summary & Render Progress */}
        <section className="lg:col-span-5 flex flex-col justify-between bg-[#15181F] border border-[#262C38] rounded-lg p-5 space-y-5">
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-white">Tóm tắt & Tiến trình render</h2>

            <dl className="space-y-2 text-xs border-b border-[#262C38] pb-4">
              <div className="flex justify-between">
                <dt className="text-[#6C7587]">Thời lượng dự kiến</dt>
                <dd className="font-mono text-[#EDF0F5]">
                  {projectDurationSec > 0
                    ? formatShortDuration(projectDurationSec)
                    : 'Chưa đọc được'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#6C7587]">Dung lượng ước tính (tham khảo)</dt>
                <dd className="font-mono text-[#EDF0F5]">~{estimatedSizeMb} MB</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#6C7587] shrink-0">Đường dẫn xuất</dt>
                <dd className="font-mono text-[#A0A8B8] truncate">
                  {exportConfig.outputDirectory}\\{exportConfig.fileName}.{exportConfig.format}
                </dd>
              </div>
            </dl>

            {/* Honest Render Progress Box */}
            <div className="p-3.5 rounded-md bg-[#0E1014] border border-[#262C38] space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#EDF0F5] flex items-center gap-1.5">
                  <HardDrive className="w-3.5 h-3.5 text-[#F97316]" />
                  <span>Tiến trình FFmpeg</span>
                </span>
                <span className="font-mono text-[#F97316]">
                  {renderState === 'rendering'
                    ? 'Đang render'
                    : renderState === 'success'
                      ? 'Hoàn tất'
                      : renderState === 'error'
                        ? 'Có lỗi'
                        : 'Sẵn sàng'}
                </span>
              </div>

              <div className="h-2 w-full rounded bg-[#1A1E26] overflow-hidden">
                <div className="h-full w-0 bg-[#2F81F7]" />
              </div>

              <div className="flex items-start gap-2 pt-1 text-xs text-[#A0A8B8]">
                <AlertTriangle className="w-3.5 h-3.5 text-[#F97316] mt-0.5 shrink-0" />
                <p className="leading-relaxed">{statusMessage}</p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleStartExport}
            disabled={renderState === 'rendering'}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-white bg-[#2F81F7] hover:bg-[#256EDB] disabled:opacity-60 rounded-md transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Bắt đầu xuất video (FFmpeg)</span>
          </button>
        </section>
      </div>
    </div>
  );
}
