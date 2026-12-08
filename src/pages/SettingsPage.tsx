import { Cpu, Folder, KeyRound, Save, ShieldAlert, Wrench } from 'lucide-react';
import { useState } from 'react';
import { ToastLevel } from '../hooks/useToast';
import { desktopBridge } from '../services/bridge';
import { AiProviderId, AppSettings, ComputeDevice } from '../types/settings';

interface SettingsPageProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void | Promise<void>;
  onNotify: (title: string, message: string, level?: ToastLevel) => void;
}

export function SettingsPage({
  settings,
  onUpdateSettings,
  onNotify,
}: SettingsPageProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [isInstallingWhisperX, setIsInstallingWhisperX] = useState(false);

  const handleSaveUiPreferences = async () => {
    await onUpdateSettings(draft);
  };

 
const handleVerifyBinaries = async () => {
  const res = await desktopBridge.verifyBinaryPaths();

  if (!res.data) {
    onNotify(
      'Kiểm tra FFmpeg & FFprobe thất bại',
      res.message,
      'error'
    );
    return;
  }

  const { ffmpeg, ffprobe, nvencEncoderListed, nvencMessage } = res.data;

  const details = [
    `FFmpeg: ${ffmpeg.available ? 'Đã tìm thấy' : 'Không tìm thấy'}`,
    ffmpeg.path ? `Đường dẫn: ${ffmpeg.path}` : '',
    ffmpeg.version ? `Phiên bản: ${ffmpeg.version}` : '',
    '',
    `FFprobe: ${ffprobe.available ? 'Đã tìm thấy' : 'Không tìm thấy'}`,
    ffprobe.path ? `Đường dẫn: ${ffprobe.path}` : '',
    ffprobe.version ? `Phiên bản: ${ffprobe.version}` : '',
    '',
    `NVENC: ${nvencEncoderListed ? 'Có encoder' : 'Chưa có encoder'}`,
    nvencMessage,
  ].filter((line) => line !== undefined);

  onNotify(
    res.ok
      ? 'Kết nối FFmpeg thành công'
      : 'Kiểm tra công cụ video',
    `${res.message}\n\n${details.join('\n')}`,
    res.ok ? 'info' : 'warning'
  );

  if (ffmpeg.path && ffprobe.path) {
    setDraft((previous) => ({
      ...previous,
      ffmpegPath: ffmpeg.path!,
      ffprobePath: ffprobe.path!,
    }));
  }
};


  const handleInstallWhisperX = async () => {
    setIsInstallingWhisperX(true);
    try {
      const result = await desktopBridge.installWhisperX();
      onNotify(
        result.ok ? 'Cài đặt WhisperX hoàn tất' : 'Cài đặt WhisperX thất bại',
        result.message,
        result.ok ? 'info' : 'error'
      );
    } finally {
      setIsInstallingWhisperX(false);
    }
  };

  const handlePickDataDir = async () => {
    const res = await desktopBridge.pickDirectory('Chọn thư mục dữ liệu Datedit');
    if (res.ok && res.data) {
      setDraft((previous) => ({ ...previous, dataDirectory: res.data!.path }));
    } else if (res.status !== 'cancelled') {
      onNotify('Không chọn được thư mục dữ liệu', res.message, 'warning');
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="pb-5 border-b border-[#262C38]">
        <h1 className="text-xl font-bold text-white">Cài đặt hệ thống (Settings)</h1>
        <p className="mt-1 text-sm text-[#A0A8B8]">
          Cấu hình ngôn ngữ và trạng thái AI của Datedit Web. Video và dự án được lưu trong IndexedDB của trình duyệt.
        </p>
      </div>

      {/* Section 1: AI Provider & API Key Security */}
      <section className="bg-[#15181F] border border-[#262C38] rounded-lg p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#2F81F7]" />
            <span>AI Provider & chế độ xử lý</span>
          </h2>
          <span className="text-xs text-[#F97316]">Gemini AI · API key phía máy chủ</span>
        </div>

        <div className="flex items-start gap-2.5 p-3 rounded-md bg-[#0E1014] border border-[#262C38] text-xs text-[#A0A8B8]">
          <ShieldAlert className="w-4 h-4 text-[#F97316] mt-0.5 shrink-0" />
          <p className="leading-relaxed">
            AI Editing hiện trích xuất âm thanh trong trình duyệt và gửi từng đoạn âm thanh tới Gemini qua API máy chủ Vercel. API key không được đưa vào mã JavaScript phía trình duyệt. Hãy cấu hình GEMINI_API_KEY trong Vercel → Project Settings → Environment Variables.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#A0A8B8] mb-1.5">AI Provider</label>
            <select
              value={draft.aiProvider}
              onChange={(e) =>
                setDraft((p) => ({ ...p, aiProvider: e.target.value as AiProviderId }))
              }
              className="w-full px-3 py-2 text-xs bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5]"
            >
              <option value="gemini">Google Gemini API</option>
              <option value="openai">OpenAI API</option>
              <option value="anthropic">Anthropic Claude API</option>
              <option value="local-ollama">Local LLM (Ollama trên Windows)</option>
            </select>
          </div>

          <div className="flex items-center rounded-md bg-[#0E1014] border border-[#262C38] px-3 py-3 text-xs text-[#A0A8B8]">
            Datedit Web sử dụng Gemini API đã cấu hình ở máy chủ. Không nhập API key vào trình duyệt.
          </div>
        </div>
      </section>

      {desktopBridge.getCapabilities().tauriConnected && (
      {/* Section 2: FFmpeg & WhisperX & GPU/CPU */}
      <section className="bg-[#15181F] border border-[#262C38] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Wrench className="w-4 h-4 text-[#F97316]" />
            <span>FFmpeg, FFprobe & WhisperX cục bộ</span>
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleInstallWhisperX}
              disabled={isInstallingWhisperX}
              className="px-3 py-1.5 text-xs font-medium text-white bg-[#2F81F7] hover:bg-[#256EDB] disabled:opacity-60 rounded-md transition-colors"
            >
              {isInstallingWhisperX ? 'Đang cài WhisperX...' : 'Cài đặt WhisperX'}
            </button>
            <button
              type="button"
              onClick={handleVerifyBinaries}
              className="px-3 py-1.5 text-xs font-medium text-[#EDF0F5] bg-[#212630] hover:bg-[#2A303D] border border-[#333B4A] rounded-md transition-colors"
            >
              Kiểm tra FFmpeg
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#A0A8B8] mb-1.5">Đường dẫn FFmpeg</label>
            <input
              type="text"
              value={draft.ffmpegPath}
              onChange={(e) => setDraft((p) => ({ ...p, ffmpegPath: e.target.value }))}
              className="w-full px-3 py-2 text-xs font-mono bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5]"
            />
          </div>

          <div>
            <label className="block text-xs text-[#A0A8B8] mb-1.5">Đường dẫn FFprobe</label>
            <input
              type="text"
              value={draft.ffprobePath}
              onChange={(e) => setDraft((p) => ({ ...p, ffprobePath: e.target.value }))}
              className="w-full px-3 py-2 text-xs font-mono bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#A0A8B8] mb-1.5">Mô hình WhisperX</label>
            <select
              value={draft.whisperxModel}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  whisperxModel: e.target.value as AppSettings['whisperxModel'],
                }))
              }
              className="w-full px-3 py-2 text-xs font-mono bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5]"
            >
              <option value="small">small (Nhẹ · Phù hợp CPU / VRAM 4GB)</option>
              <option value="medium">medium (Cân bằng tiếng Việt)</option>
              <option value="large-v3">large-v3 (Chính xác nhất · VRAM 8GB+)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-[#A0A8B8] mb-1.5">
              Thiết bị xử lý (GPU / CPU)
            </label>
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#6C7587] shrink-0" />
              <select
                value={draft.computeDevice}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, computeDevice: e.target.value as ComputeDevice }))
                }
                className="flex-1 px-3 py-2 text-xs bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5]"
              >
                <option value="auto">Tự động chọn NVIDIA CUDA nếu có</option>
                <option value="cuda-gpu">Ưu tiên GPU (CUDA)</option>
                <option value="cpu">Chỉ dùng CPU</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      )}

      {/* Section 3: Language & Data Directory */}
      <section className="bg-[#15181F] border border-[#262C38] rounded-lg p-5 space-y-4">
        <h2 className="text-sm font-semibold text-white">Ngôn ngữ & lưu trữ</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#A0A8B8] mb-1.5">Ngôn ngữ giao diện</label>
            <select
              value={draft.language}
              onChange={(e) =>
                setDraft((p) => ({ ...p, language: e.target.value as 'vi' | 'en' }))
              }
              className="w-full px-3 py-2 text-xs bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5]"
            >
              <option value="vi">Tiếng Việt</option>
              <option value="en">English (Sắp hỗ trợ đầy đủ)</option>
            </select>
          </div>

          {desktopBridge.getCapabilities().tauriConnected && (
          <div>
            <label className="block text-xs text-[#A0A8B8] mb-1.5">Thư mục dữ liệu cục bộ</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={draft.dataDirectory}
                onChange={(e) => setDraft((p) => ({ ...p, dataDirectory: e.target.value }))}
                className="flex-1 px-3 py-2 text-xs font-mono bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5]"
              />
              <button
                type="button"
                onClick={handlePickDataDir}
                className="flex items-center gap-1 px-3 py-2 text-xs text-[#EDF0F5] bg-[#212630] hover:bg-[#2A303D] border border-[#333B4A] rounded-md transition-colors shrink-0"
              >
                <Folder className="w-3.5 h-3.5" />
                <span>Duyệt</span>
              </button>
            </div>
          </div
          )}>
        </div>
      </section>

      <div className="flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={handleSaveUiPreferences}
          className="flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#2F81F7] hover:bg-[#256EDB] rounded-md transition-colors"
        >
          <Save className="w-4 h-4" />
          <span>Lưu tùy chọn giao diện</span>
        </button>
      </div>
    </div>
  );
}
