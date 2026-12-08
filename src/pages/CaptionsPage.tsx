import { Captions, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { MediaThumbnail } from '../components/MediaThumbnail';
import { ToastLevel } from '../hooks/useToast';
import { desktopBridge } from '../services/bridge';
import { CaptionSegment, CaptionStyleConfig } from '../types/editor';
import { VideoProject } from '../types/project';

interface CaptionsPageProps {
  project: VideoProject;
  captions: CaptionSegment[];
  captionStyle: CaptionStyleConfig;
  onUpdateCaption: (id: string, patch: Partial<CaptionSegment>) => void;
  onAddCaption: () => void;
  onDeleteCaption: (id: string) => void;
  onUpdateStyle: (patch: Partial<CaptionStyleConfig>) => void;
  onNotify: (title: string, message: string, level?: ToastLevel) => void;
}

export function CaptionsPage({
  project,
  captions,
  captionStyle,
  onUpdateCaption,
  onAddCaption,
  onDeleteCaption,
  onUpdateStyle,
  onNotify,
}: CaptionsPageProps) {
  const [selectedCaptionId, setSelectedCaptionId] = useState<string>(captions[0]?.id ?? '');

  const activeCaption =
    captions.find((c) => c.id === selectedCaptionId) ?? captions[0] ?? null;

  const handleAutoGenerateCaptions = async () => {
    const res = await desktopBridge.runAiAnalysis(project.id);
    if (!res.ok) {
      onNotify('Tạo phụ đề tự động — Chưa triển khai', res.message, 'warning');
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <section className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-5 border-b border-[#262C38]">
        <div>
          <h1 className="text-xl font-bold text-white">Phụ đề (Captions)</h1>
          <p className="mt-1 text-sm text-[#A0A8B8]">
            Chỉnh sửa nội dung, thời gian hiển thị và thiết lập kiểu chữ phụ đề · Danh sách hiện tại là{' '}
            <span className="text-[#F97316] font-medium">Dữ liệu demo</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onAddCaption}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#EDF0F5] bg-[#1A1E26] hover:bg-[#232834] border border-[#333B4A] rounded-md transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm dòng phụ đề</span>
          </button>

          <button
            type="button"
            onClick={handleAutoGenerateCaptions}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#2F81F7] hover:bg-[#256EDB] rounded-md transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            <span>Tạo phụ đề bằng WhisperX</span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Editable Caption List */}
        <section className="lg:col-span-7 bg-[#15181F] border border-[#262C38] rounded-lg flex flex-col overflow-hidden">
          <div className="px-4 py-3 bg-[#181C24] border-b border-[#262C38] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              Danh sách phụ đề ({captions.length} dòng)
            </h2>
            <span className="text-xs text-[#6C7587]">Chỉnh trực tiếp nội dung và giây</span>
          </div>

          {captions.length === 0 ? (
            <div className="p-8 text-center">
              <Captions className="w-7 h-7 text-[#6C7587] mx-auto mb-2" />
              <p className="text-sm text-[#EDF0F5]">Chưa có dòng phụ đề nào</p>
              <button
                type="button"
                onClick={onAddCaption}
                className="mt-3 px-4 py-2 text-xs font-medium text-white bg-[#2F81F7] rounded-md"
              >
                Thêm dòng đầu tiên
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#262C38] overflow-y-auto max-h-[600px]">
              {captions.map((cap, index) => {
                const isSelected = cap.id === activeCaption?.id;
                return (
                  <div
                    key={cap.id}
                    onClick={() => setSelectedCaptionId(cap.id)}
                    className={`p-3.5 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#1D2533]/70' : 'hover:bg-[#1A1E26]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono text-[#6C7587]">#{index + 1}</span>
                        <span className="text-[#A0A8B8]">
                          {cap.isDemo ? 'Dữ liệu demo' : 'Tự thêm'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-1 text-[11px] text-[#A0A8B8]">
                          <span>Bắt đầu (s)</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            value={cap.startSec}
                            onChange={(e) =>
                              onUpdateCaption(cap.id, {
                                startSec: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-16 px-2 py-1 text-xs font-mono bg-[#0E1014] border border-[#262C38] rounded text-white focus:outline-none focus:border-[#2F81F7]"
                          />
                        </label>
                        <label className="flex items-center gap-1 text-[11px] text-[#A0A8B8]">
                          <span>Kết thúc (s)</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0.1"
                            value={cap.endSec}
                            onChange={(e) =>
                              onUpdateCaption(cap.id, {
                                endSec: Math.max(cap.startSec + 0.2, Number(e.target.value) || 0.2),
                              })
                            }
                            className="w-16 px-2 py-1 text-xs font-mono bg-[#0E1014] border border-[#262C38] rounded text-white focus:outline-none focus:border-[#2F81F7]"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteCaption(cap.id);
                          }}
                          aria-label="Xóa phụ đề"
                          className="p-1.5 rounded text-[#6C7587] hover:text-red-400 hover:bg-[#232834] transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={cap.text}
                      onChange={(e) => onUpdateCaption(cap.id, { text: e.target.value })}
                      className="w-full px-3 py-2 text-xs bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5] focus:outline-none focus:border-[#2F81F7] resize-none"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Live Preview + Typography Settings */}
        <section className="lg:col-span-5 space-y-5">
          {/* Preview Frame */}
          <div className="bg-[#15181F] border border-[#262C38] rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-[#181C24] border-b border-[#262C38] flex items-center justify-between">
              <span className="text-xs font-semibold text-white">Xem trước kiểu phụ đề</span>
              <span className="text-[11px] font-mono text-[#6C7587]">{project.aspectRatio}</span>
            </div>

            <div className="p-4 bg-[#0B0D11] flex items-center justify-center">
              <div className="relative aspect-video w-full rounded overflow-hidden border border-[#262C38] bg-black">
                <MediaThumbnail
                  src={project.thumbnailDataUrl ?? undefined}
                  alt={project.name}
                  className="w-full h-full opacity-90"
                />
                <div
                  className={`absolute inset-x-4 flex justify-center ${
                    captionStyle.position === 'top'
                      ? 'top-4'
                      : captionStyle.position === 'center'
                        ? 'top-1/2 -translate-y-1/2'
                        : 'bottom-4'
                  }`}
                >
                  <div
                    style={{
                      fontFamily: captionStyle.fontFamily,
                      fontSize: `${Math.max(13, Math.round(captionStyle.fontSizePx * 0.72))}px`,
                      fontWeight: captionStyle.fontWeight,
                      color: captionStyle.textColor,
                      backgroundColor: `rgba(14, 16, 20, ${captionStyle.backgroundOpacity / 100})`,
                    }}
                    className={`px-3 py-1.5 rounded text-center leading-snug max-w-[92%] ${
                      captionStyle.uppercase ? 'uppercase' : ''
                    }`}
                  >
                    {activeCaption?.text ?? 'Mẫu hiển thị phụ đề Datedit'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Typography Controls */}
          <div className="bg-[#15181F] border border-[#262C38] rounded-lg p-4 space-y-4">
            <h2 className="text-sm font-semibold text-white">Thiết lập kiểu chữ</h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#A0A8B8] mb-1">Phông chữ</label>
                <select
                  value={captionStyle.fontFamily}
                  onChange={(e) => onUpdateStyle({ fontFamily: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs bg-[#0E1014] border border-[#262C38] rounded text-[#EDF0F5]"
                >
                  <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                  <option value="Segoe UI">Segoe UI (Windows)</option>
                  <option value="Arial">Arial Bold</option>
                  <option value="JetBrains Mono">JetBrains Mono</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#A0A8B8] mb-1">Độ đậm</label>
                <select
                  value={captionStyle.fontWeight}
                  onChange={(e) =>
                    onUpdateStyle({ fontWeight: e.target.value as CaptionStyleConfig['fontWeight'] })
                  }
                  className="w-full px-2.5 py-2 text-xs bg-[#0E1014] border border-[#262C38] rounded text-[#EDF0F5]"
                >
                  <option value="500">Medium (500)</option>
                  <option value="600">SemiBold (600)</option>
                  <option value="700">Bold (700)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#A0A8B8] mb-1">
                  Cỡ chữ ({captionStyle.fontSizePx}px)
                </label>
                <input
                  type="range"
                  min={16}
                  max={44}
                  value={captionStyle.fontSizePx}
                  onChange={(e) => onUpdateStyle({ fontSizePx: Number(e.target.value) })}
                  className="w-full accent-[#2F81F7]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#A0A8B8] mb-1">
                  Độ mờ nền ({captionStyle.backgroundOpacity}%)
                </label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={captionStyle.backgroundOpacity}
                  onChange={(e) => onUpdateStyle({ backgroundOpacity: Number(e.target.value) })}
                  className="w-full accent-[#2F81F7]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#A0A8B8] mb-1">Màu chữ</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={captionStyle.textColor}
                    onChange={(e) => onUpdateStyle({ textColor: e.target.value })}
                    className="h-8 w-10 bg-transparent border border-[#262C38] rounded cursor-pointer"
                  />
                  <span className="text-xs font-mono text-[#A0A8B8]">{captionStyle.textColor}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#A0A8B8] mb-1">Màu nhấn từ khóa</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={captionStyle.highlightColor}
                    onChange={(e) => onUpdateStyle({ highlightColor: e.target.value })}
                    className="h-8 w-10 bg-transparent border border-[#262C38] rounded cursor-pointer"
                  />
                  <span className="text-xs font-mono text-[#A0A8B8]">
                    {captionStyle.highlightColor}
                  </span>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#A0A8B8] mb-1.5">Vị trí hiển thị</label>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#0E1014] border border-[#262C38] rounded-md">
                {(['top', 'center', 'bottom'] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => onUpdateStyle({ position: pos })}
                    className={`py-1.5 text-xs font-medium rounded transition-colors ${
                      captionStyle.position === pos
                        ? 'bg-[#212630] text-white'
                        : 'text-[#A0A8B8] hover:text-white'
                    }`}
                  >
                    {pos === 'top' ? 'Trên' : pos === 'center' ? 'Giữa' : 'Dưới'}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#EDF0F5] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={captionStyle.uppercase}
                onChange={(e) => onUpdateStyle({ uppercase: e.target.checked })}
                className="accent-[#2F81F7]"
              />
              <span>Viết hoa toàn bộ chữ phụ đề</span>
            </label>
          </div>
        </section>
      </div>
    </div>
  );
}
