import { Check, CopyCheck, Film, Search, Sliders } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { ToastLevel } from '../hooks/useToast';
import { analyzeReferenceStyle, BrowserStyleResult } from '../services/browserStyle';
import { CloneStyleDraft, EditingStylePreset } from '../types/ai';
import { TargetPlatform } from '../types/project';

interface StylesPageProps {
  styles: EditingStylePreset[];
  activeStyleId?: string;
  onApplyStyle: (styleId: string) => void;
  onNotify: (title: string, message: string, level?: ToastLevel) => void;
}

export function StylesPage({
  styles,
  activeStyleId,
  onApplyStyle,
  onNotify,
}: StylesPageProps) {
  const [platformFilter, setPlatformFilter] = useState<'all' | TargetPlatform>('all');
  const [query, setQuery] = useState('');
  const referenceInputRef = useRef<HTMLInputElement | null>(null);
  const [referenceFile, setReferenceFile] = useState<File | null>(null);
  const [styleAnalysis, setStyleAnalysis] = useState<BrowserStyleResult | null>(null);
  const [isAnalyzingStyle, setIsAnalyzingStyle] = useState(false);
  const [cloneDraft, setCloneDraft] = useState<CloneStyleDraft>({
    referenceVideoPath: '',
    referenceFileName: '',
    analyzePacing: true,
    analyzeCaptionTypography: true,
    analyzeColorGrade: true,
    analyzeAudioDynamics: true,
    excludeOriginalContent: true,
  });

  const filteredStyles = useMemo(() => {
    return styles.filter((style) => {
      const matchPlat = platformFilter === 'all' || style.platform === platformFilter;
      const q = query.trim().toLowerCase();
      const matchQuery =
        !q ||
        style.name.toLowerCase().includes(q) ||
        style.description.toLowerCase().includes(q) ||
        style.platform.toLowerCase().includes(q);
      return matchPlat && matchQuery;
    });
  }, [styles, platformFilter, query]);

  const handleCloneStyle = async () => {
    if (!referenceFile) {
      onNotify('Chưa chọn video tham chiếu', 'Hãy chọn một video mẫu từ máy tính trước khi phân tích.', 'warning');
      referenceInputRef.current?.click();
      return;
    }
    setIsAnalyzingStyle(true);
    try {
      const result = await analyzeReferenceStyle(referenceFile, styles, {
        pacing: cloneDraft.analyzePacing,
        captions: cloneDraft.analyzeCaptionTypography,
        color: cloneDraft.analyzeColorGrade,
        audio: cloneDraft.analyzeAudioDynamics,
      });
      setStyleAnalysis(result);
      onNotify('Phân tích phong cách hoàn tất', `AI đã đối chiếu video tham chiếu với preset "${styles.find((style) => style.id === result.recommendedStyleId)?.name || result.recommendedStyleId}".`, 'info');
    } catch (error) {
      onNotify('Clone Style thất bại', error instanceof Error ? error.message : String(error), 'error');
    } finally {
      setIsAnalyzingStyle(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <section className="pb-5 border-b border-[#262C38]">
        <h1 className="text-xl font-bold text-white">17 Phong cách dựng video (Styles)</h1>
        <p className="mt-1 text-sm text-[#A0A8B8]">
          Bộ preset nhịp cắt, phụ đề, màu sắc và âm thanh tối ưu riêng cho YouTube, TikTok, Instagram Reels và YouTube Shorts.
        </p>
      </section>

      {/* Clone Style Panel */}
      <section
        aria-label="Clone Style từ video tham chiếu"
        className="bg-[#15181F] border border-[#262C38] rounded-lg p-5 space-y-4"
      >
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <CopyCheck className="w-4 h-4 text-[#F97316]" />
              <span>Clone Style từ video tham chiếu (Không sao chép nội dung)</span>
            </h2>
            <p className="mt-1 text-xs text-[#A0A8B8]">
              Chỉ học cấu trúc nhịp cắt (cut pacing), kích thước/vị trí phụ đề, bảng màu và độ lớn âm thanh.
              Không sao chép hình ảnh, giọng nói hay kịch bản của video mẫu.
            </p>
          </div>
          <span className="text-xs font-medium text-[#F97316] shrink-0">
            Gemini Vision · phân tích khung hình video
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-6">
            <label className="block text-xs text-[#A0A8B8] mb-1.5">Video tham chiếu từ máy tính</label>
            <div className="flex gap-2">
              <input type="text" readOnly value={referenceFile?.name ?? ''} placeholder="Chưa chọn video tham chiếu" className="flex-1 px-3 py-2 text-xs font-mono bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5] placeholder-[#6C7587]" />
              <input ref={referenceInputRef} type="file" accept="video/*" className="hidden" onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                setReferenceFile(file);
                setStyleAnalysis(null);
                if (file) setCloneDraft((previous) => ({ ...previous, referenceFileName: file.name }));
                event.target.value = '';
              }} />
              <button type="button" onClick={() => referenceInputRef.current?.click()} className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#EDF0F5] bg-[#212630] hover:bg-[#2A303D] border border-[#333B4A] rounded-md transition-colors whitespace-nowrap">
                <Film className="w-3.5 h-3.5" /><span>Chọn file</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-[#EDF0F5]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={cloneDraft.analyzePacing}
                onChange={(e) =>
                  setCloneDraft((p) => ({ ...p, analyzePacing: e.target.checked }))
                }
                className="accent-[#2F81F7]"
              />
              <span>Nhịp cắt</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={cloneDraft.analyzeCaptionTypography}
                onChange={(e) =>
                  setCloneDraft((p) => ({ ...p, analyzeCaptionTypography: e.target.checked }))
                }
                className="accent-[#2F81F7]"
              />
              <span>Kiểu phụ đề</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={cloneDraft.analyzeColorGrade}
                onChange={(e) =>
                  setCloneDraft((p) => ({ ...p, analyzeColorGrade: e.target.checked }))
                }
                className="accent-[#2F81F7]"
              />
              <span>Tông màu</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={cloneDraft.analyzeAudioDynamics}
                onChange={(e) =>
                  setCloneDraft((p) => ({ ...p, analyzeAudioDynamics: e.target.checked }))
                }
                className="accent-[#2F81F7]"
              />
              <span>Âm lượng</span>
            </label>
          </div>

          <div className="lg:col-span-2 flex justify-end">
            <button
              type="button"
              onClick={handleCloneStyle}
              disabled={isAnalyzingStyle}
              className="w-full lg:w-auto px-4 py-2 text-xs font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] rounded-md transition-colors whitespace-nowrap"
            >
              Trích xuất Style
            </button>
          </div>
        </div>
      </section>

      {styleAnalysis && (
        <section className="bg-[#15181F] border border-[#2F81F7]/40 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-white">Kết quả phân tích video tham chiếu</h3>
            <span className="text-xs text-[#A0A8B8]">Độ tin cậy AI: {Math.round(styleAnalysis.confidence * 100)}%</span>
          </div>
          <p className="text-sm text-[#EDF0F5]">{styleAnalysis.summary}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-[#A0A8B8]">
            {cloneDraft.analyzePacing && <p><strong className="text-white">Nhịp dựng:</strong> {styleAnalysis.pacing}</p>}
            {cloneDraft.analyzeCaptionTypography && <p><strong className="text-white">Kiểu phụ đề:</strong> {styleAnalysis.captionTypography}</p>}
            {cloneDraft.analyzeColorGrade && <p><strong className="text-white">Màu sắc:</strong> {styleAnalysis.colorGrade}</p>}
            {cloneDraft.analyzeAudioDynamics && <p><strong className="text-white">Âm thanh:</strong> {styleAnalysis.audioDynamics}</p>}
          </div>
          <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#262C38]">
            <span className="text-xs text-[#A0A8B8]">Preset phù hợp: <strong className="text-white">{styles.find((style) => style.id === styleAnalysis.recommendedStyleId)?.name}</strong></span>
            <button type="button" onClick={() => onApplyStyle(styleAnalysis.recommendedStyleId)} className="px-3 py-2 text-xs font-semibold text-white bg-[#2F81F7] rounded-md hover:bg-[#256EDB]">Áp dụng preset</button>
          </div>
          <p className="text-[11px] text-[#6C7587]">AI phân tích tối đa 6 khung hình tĩnh. Nhịp cắt và âm thanh không thể đo chính xác chỉ từ ảnh; nhận xét này không thay thế phân tích toàn bộ video.</p>
        </section>
      )}

      {/* Filters */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#15181F] border border-[#262C38] rounded-md overflow-x-auto">
          {(['all', 'YouTube', 'TikTok', 'Reels', 'Shorts'] as const).map((plat) => {
            const count =
              plat === 'all'
                ? styles.length
                : styles.filter((s) => s.platform === plat).length;
            return (
              <button
                key={plat}
                type="button"
                onClick={() => setPlatformFilter(plat)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  platformFilter === plat
                    ? 'bg-[#212630] text-white'
                    : 'text-[#A0A8B8] hover:text-white'
                }`}
              >
                {plat === 'all' ? `Tất cả (${count})` : `${plat} (${count})`}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#6C7587] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm phong cách..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#15181F] border border-[#262C38] rounded-md text-[#EDF0F5] placeholder-[#6C7587] focus:outline-none focus:border-[#2F81F7]"
          />
        </div>
      </section>

      {/* 17 Styles Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredStyles.map((style) => {
          const isApplied = activeStyleId === style.id;
          return (
            <article
              key={style.id}
              className={`bg-[#15181F] border rounded-lg p-4 flex flex-col justify-between gap-4 transition-colors ${
                isApplied ? 'border-[#2F81F7]' : 'border-[#262C38] hover:border-[#333B4A]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-[#6C7587]">
                    {String(style.index).padStart(2, '0')} · {style.platform}
                  </span>
                  <span className="font-mono text-[#F97316]">{style.cutInterval}</span>
                </div>

                <h3 className="mt-1.5 text-sm font-semibold text-white">{style.name}</h3>
                <p className="mt-1.5 text-xs text-[#A0A8B8] leading-relaxed">{style.description}</p>

                <dl className="mt-3 pt-3 border-t border-[#262C38] space-y-1.5 text-xs">
                  <div className="flex justify-between gap-3">
                    <dt className="text-[#6C7587] shrink-0">Nhịp cắt</dt>
                    <dd className="text-[#EDF0F5] text-right">{style.pacing}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-[#6C7587] shrink-0">Phụ đề</dt>
                    <dd className="text-[#EDF0F5] text-right">{style.captionPreset}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-[#6C7587] shrink-0">Màu sắc</dt>
                    <dd className="text-[#EDF0F5] text-right">{style.colorTone}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-[#6C7587] shrink-0">Âm thanh</dt>
                    <dd className="text-[#EDF0F5] text-right">{style.audioProfile}</dd>
                  </div>
                </dl>
              </div>

              <button
                type="button"
                onClick={() => onApplyStyle(style.id)}
                className={`w-full flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-md transition-colors ${
                  isApplied
                    ? 'bg-[#2F81F7] text-white'
                    : 'bg-[#212630] hover:bg-[#2A303D] text-[#EDF0F5]'
                }`}
              >
                {isApplied ? <Check className="w-3.5 h-3.5" /> : <Sliders className="w-3.5 h-3.5" />}
                <span>{isApplied ? 'Đang áp dụng cho dự án' : 'Chọn phong cách này'}</span>
              </button>
            </article>
          );
        })}
      </section>
    </div>
  );
}
