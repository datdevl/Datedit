import {
  AlertCircle,
  CheckSquare,
  Clock,
  Cpu,
  MessageSquareText,
  Scissors,
  Sparkles,
  Square,
  VolumeX,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { ToastLevel } from '../hooks/useToast';
import { CutReason, SuggestedCutSegment, TranscriptLine } from '../types/ai';
import { VideoProject } from '../types/project';
import { formatSecondsDot } from '../utils/timecode';

interface AiEditingPageProps {
  project: VideoProject;
  transcript: TranscriptLine[];
  suggestedCuts: SuggestedCutSegment[];
  onToggleCutSelection: (cutId: string) => void;
  onSelectAllByReason: (reason: CutReason | 'all', selected: boolean) => void;
  onJumpToEditorTime: (sec: number) => void;
  onAnalyze: () => Promise<void>;
  onApplyCuts: () => void;
  onNotify: (title: string, message: string, level?: ToastLevel) => void;
}

const REASON_LABELS: Record<CutReason, string> = {
  silence: 'Khoảng lặng',
  filler: 'Từ đệm',
  retake: 'Nói vấp / lặp',
  pacing: 'Nhịp chuyển cảnh',
};

export function AiEditingPage({
  project,
  transcript,
  suggestedCuts,
  onToggleCutSelection,
  onSelectAllByReason,
  onJumpToEditorTime,
  onAnalyze,
  onApplyCuts,
  onNotify,
}: AiEditingPageProps) {
  const [reasonFilter, setReasonFilter] = useState<'all' | CutReason>('all');
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const filteredCuts = useMemo(() => {
    if (reasonFilter === 'all') return suggestedCuts;
    return suggestedCuts.filter((c) => c.reason === reasonFilter);
  }, [suggestedCuts, reasonFilter]);

  const stats = useMemo(() => {
    const silences = suggestedCuts.filter((c) => c.reason === 'silence');
    const fillers = suggestedCuts.filter((c) => c.reason === 'filler');
    const selected = suggestedCuts.filter((c) => c.selectedForRemoval);
    const savedSec = selected.reduce((sum, c) => sum + (c.endSec - c.startSec), 0);
    return {
      silenceCount: silences.length,
      fillerCount: fillers.length,
      selectedCount: selected.length,
      savedSec,
    };
  }, [suggestedCuts]);

  const handleRunAnalysis = async () => {
    setIsAnalyzing(true);
    try {
      await onAnalyze();
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <section className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-5 border-b border-[#262C38]">
        <div>
          <h1 className="text-xl font-bold text-white">AI Editing · Phân tích & Đề xuất cắt</h1>
          <p className="mt-1 text-sm text-[#A0A8B8]">
            Nhận diện lời nói, phát hiện khoảng lặng, từ đệm và đề xuất đoạn cắt · Âm thanh được tách trong trình duyệt, Gemini AI tạo transcript; bộ phân tích RMS cục bộ tìm khoảng lặng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isAnalyzing}
            onClick={handleRunAnalysis}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#2F81F7] hover:bg-[#256EDB] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            <span>{isAnalyzing ? 'Đang phân tích âm thanh...' : 'Phân tích video bằng Gemini AI'}</span>
          </button>

          <button
            type="button"
            onClick={onApplyCuts}
            className="flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#EDF0F5] bg-[#1A1E26] hover:bg-[#232834] border border-[#333B4A] rounded-md transition-colors whitespace-nowrap"
          >
            <Scissors className="w-4 h-4 text-[#F97316]" />
            <span>Áp dụng đoạn đã chọn lên Timeline</span>
          </button>
        </div>
      </section>

      <div className="flex items-start gap-3 p-3.5 rounded-lg bg-[#15181F] border border-[#262C38]">
        <AlertCircle className="w-4 h-4 text-[#2F81F7] mt-0.5 shrink-0" />
        <div className="text-xs text-[#A0A8B8] leading-relaxed">
          <strong className="text-[#EDF0F5]">Phân tích trên website.</strong> Gemini AI nhận dạng lời nói theo từng đoạn âm thanh; trình duyệt tự phân tích mức âm lượng để tìm khoảng lặng. Hãy nghe lại đề xuất và kiểm tra timestamp trước khi áp dụng. Máy chủ cần cấu hình GEMINI_API_KEY.
        </div>
      </div>

      {/* Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#15181F] border border-[#262C38] rounded-lg p-4">
          <div className="flex items-center justify-between text-xs text-[#A0A8B8]">
            <span>Khoảng lặng phát hiện</span>
            <VolumeX className="w-4 h-4 text-[#2F81F7]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono text-white">{stats.silenceCount}</p>
          <p className="mt-1 text-xs text-[#6C7587]">Browser RMS · ngưỡng âm lượng thấp</p>
        </div>

        <div className="bg-[#15181F] border border-[#262C38] rounded-lg p-4">
          <div className="flex items-center justify-between text-xs text-[#A0A8B8]">
            <span>Từ đệm phát hiện</span>
            <MessageSquareText className="w-4 h-4 text-[#F97316]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono text-white">{stats.fillerCount}</p>
          <p className="mt-1 text-xs text-[#6C7587]">"À", "thì", "ừm", "kiểu như"</p>
        </div>

        <div className="bg-[#15181F] border border-[#262C38] rounded-lg p-4">
          <div className="flex items-center justify-between text-xs text-[#A0A8B8]">
            <span>Đoạn đang chọn xóa</span>
            <Scissors className="w-4 h-4 text-[#F97316]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono text-white">
            {stats.selectedCount} / {suggestedCuts.length}
          </p>
          <p className="mt-1 text-xs text-[#6C7587]">Đồng bộ đánh dấu lên Timeline</p>
        </div>

        <div className="bg-[#15181F] border border-[#262C38] rounded-lg p-4">
          <div className="flex items-center justify-between text-xs text-[#A0A8B8]">
            <span>Thời lượng rút gọn dự kiến</span>
            <Clock className="w-4 h-4 text-[#2F81F7]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono text-[#F97316]">
            -{stats.savedSec.toFixed(1)}s
          </p>
          <p className="mt-1 text-xs text-[#6C7587]">Theo các đoạn đã chọn</p>
        </div>
      </section>

      {/* Main 2-column Workspace: Transcript + Cut List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Speech Recognition Transcript */}
        <section className="lg:col-span-6 bg-[#15181F] border border-[#262C38] rounded-lg flex flex-col overflow-hidden">
          <div className="px-4 py-3 bg-[#181C24] border-b border-[#262C38] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Transcript Gemini AI</h2>
              <p className="text-xs text-[#6C7587]">
                Từ đệm được tô màu cam · Nhấn vào câu để nhảy đến vị trí trên Timeline
              </p>
            </div>
            <Cpu className="w-4 h-4 text-[#6C7587]" />
          </div>

          <div className="divide-y divide-[#262C38] overflow-y-auto max-h-[520px]">
            {transcript.length === 0 ? (
              <p className="p-6 text-xs text-[#6C7587] text-center">Chưa có transcript. Nhấn “Phân tích video bằng Gemini AI” để bắt đầu.</p>
            ) : transcript.map((line) => (
              <div key={line.id} className="p-4 hover:bg-[#1A1E26] transition-colors">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-medium text-[#2F81F7]">{line.speaker}</span>
                  <button
                    type="button"
                    onClick={() => onJumpToEditorTime(line.startSec)}
                    className="text-xs font-mono text-[#A0A8B8] hover:text-[#F97316] transition-colors"
                  >
                    {formatSecondsDot(line.startSec)} – {formatSecondsDot(line.endSec)} →
                  </button>
                </div>
                <p className="text-sm leading-relaxed text-[#EDF0F5]">
                  {line.words.map((w) => (
                    <span
                      key={w.id}
                      onClick={() => onJumpToEditorTime(w.startSec)}
                      title={
                        w.isFiller
                          ? `Từ đệm (${formatSecondsDot(w.startSec)})`
                          : formatSecondsDot(w.startSec)
                      }
                      className={`inline-block mr-1 px-0.5 rounded cursor-pointer transition-colors ${
                        w.isFiller
                          ? 'bg-[#F97316]/20 text-[#F97316] underline decoration-[#F97316]/60'
                          : 'hover:bg-[#232834]'
                      }`}
                    >
                      {w.word}
                    </span>
                  ))}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Right: Suggested Segments for Removal */}
        <section className="lg:col-span-6 bg-[#15181F] border border-[#262C38] rounded-lg flex flex-col overflow-hidden">
          <div className="px-4 py-3 bg-[#181C24] border-b border-[#262C38] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Danh sách đoạn đề xuất xóa ({filteredCuts.length})
              </h2>
              <p className="text-xs text-[#6C7587]">
                Đánh dấu các đoạn muốn cắt khỏi video đầu ra
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSelectAllByReason(reasonFilter, true)}
                className="px-2.5 py-1 text-xs font-medium text-[#EDF0F5] bg-[#212630] hover:bg-[#2A303D] rounded transition-colors"
              >
                Chọn tất cả
              </button>
              <button
                type="button"
                onClick={() => onSelectAllByReason(reasonFilter, false)}
                className="px-2.5 py-1 text-xs font-medium text-[#A0A8B8] hover:text-white bg-[#11141A] border border-[#262C38] rounded transition-colors"
              >
                Bỏ chọn
              </button>
            </div>
          </div>

          {/* Filter Tabs */}
          <div className="px-4 py-2 border-b border-[#262C38] flex items-center gap-1 overflow-x-auto">
            {(['all', 'silence', 'filler', 'retake', 'pacing'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setReasonFilter(r)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  reasonFilter === r
                    ? 'bg-[#212630] text-white'
                    : 'text-[#A0A8B8] hover:text-white'
                }`}
              >
                {r === 'all' ? 'Tất cả' : REASON_LABELS[r]}
              </button>
            ))}
          </div>

          <div className="divide-y divide-[#262C38] overflow-y-auto max-h-[470px]">
            {filteredCuts.length === 0 ? (
              <p className="p-6 text-xs text-[#6C7587] text-center">Không có đề xuất trong bộ lọc này. Hãy chạy phân tích video.</p>
            ) : filteredCuts.map((cut) => {
              const duration = (cut.endSec - cut.startSec).toFixed(2);
              return (
                <div
                  key={cut.id}
                  className={`p-3.5 flex items-start gap-3 transition-colors ${
                    cut.selectedForRemoval ? 'bg-[#F97316]/5' : 'hover:bg-[#1A1E26]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onToggleCutSelection(cut.id)}
                    aria-label={
                      cut.selectedForRemoval ? 'Bỏ chọn đoạn cắt' : 'Chọn đoạn để xóa'
                    }
                    className="mt-0.5 text-[#F97316] shrink-0"
                  >
                    {cut.selectedForRemoval ? (
                      <CheckSquare className="w-4 h-4" />
                    ) : (
                      <Square className="w-4 h-4 text-[#6C7587]" />
                    )}
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#EDF0F5]">{cut.label}</p>
                      <span className="text-xs font-mono text-[#F97316]">
                        {formatSecondsDot(cut.startSec)} – {formatSecondsDot(cut.endSec)} ({duration}s)
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#A0A8B8] leading-relaxed">{cut.detail}</p>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-[#6C7587]">
                      <span>
                        Loại: {REASON_LABELS[cut.reason]} ·{' '}
                        {cut.selectedForRemoval ? 'Sẽ cắt bỏ' : 'Giữ lại'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onJumpToEditorTime(cut.startSec)}
                        className="text-[#2F81F7] hover:underline"
                      >
                        Xem trên Timeline →
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
