import {
  AlertCircle,
  Check,
  Film,
  Folder,
  FolderPlus,
  Loader2,
  Upload,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { desktopBridge } from '../services/bridge';
import { ToastLevel } from '../hooks/useToast';
import {
  AspectRatio,
  NewProjectInput,
  TargetPlatform,
  VideoSourceMetadata,
} from '../types/project';
import { formatShortDuration } from '../utils/timecode';
import {
  formatFileSize,
  isSupportedVideoFile,
  probeVideoFile,
  SUPPORTED_VIDEO_ACCEPT,
} from '../utils/videoProbe';

interface NewProjectPageProps {
  onCreateProject: (input: NewProjectInput) => Promise<void>;
  onCancel: () => void;
  onNotify: (title: string, message: string, level?: ToastLevel) => void;
}

const ASPECT_OPTIONS: {
  ratio: AspectRatio;
  label: string;
  platform: TargetPlatform;
  resolution: string;
  note: string;
}[] = [
  {
    ratio: '16:9',
    label: 'Ngang 16:9',
    platform: 'YouTube',
    resolution: '1920x1080 / 4K',
    note: 'YouTube video dài, Podcast, Hướng dẫn',
  },
  {
    ratio: '9:16',
    label: 'Dọc 9:16',
    platform: 'TikTok',
    resolution: '1080x1920',
    note: 'TikTok, Instagram Reels, YouTube Shorts',
  },
  {
    ratio: '4:5',
    label: 'Dọc 4:5',
    platform: 'Reels',
    resolution: '1080x1350',
    note: 'Bài đăng feed Instagram / Facebook',
  },
  {
    ratio: '1:1',
    label: 'Vuông 1:1',
    platform: 'Reels',
    resolution: '1080x1080',
    note: 'Video vuông mạng xã hội',
  },
];

export function NewProjectPage({
  onCreateProject,
  onCancel,
  onNotify,
}: NewProjectPageProps) {
  const [name, setName] = useState('');
  const [saveDirectory, setSaveDirectory] = useState('D:\\DateditProjects');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [platform, setPlatform] = useState<TargetPlatform>('YouTube');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
const [selectedVideoPath, setSelectedVideoPath] = useState<string | null>(null);
  const [videoMeta, setVideoMeta] = useState<VideoSourceMetadata | null>(null);
  const [thumbnailDataUrl, setThumbnailDataUrl] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isProbing, setIsProbing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const processSelectedFile = async (file: File) => {
    if (!isSupportedVideoFile(file)) {
      setErrorMsg(
        'Định dạng tệp không được hỗ trợ. Vui lòng chọn video MP4 (H.264) hoặc WebM được trình duyệt hỗ trợ.'
      );
      onNotify(
        'Định dạng không hợp lệ',
        'Chỉ hỗ trợ các định dạng video: MP4, MOV, MKV, AVI, WebM.',
        'error'
      );
      return;
    }

    setErrorMsg(null);
    setIsProbing(true);

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }

    try {
      const result = await probeVideoFile(file);
      if (!desktopBridge.getCapabilities().tauriConnected && !result.metadata.browserPlayable) {
        URL.revokeObjectURL(result.previewObjectUrl);
        throw new Error('Trình duyệt không giải mã được video này. Hãy dùng MP4 (H.264/AAC) hoặc WebM (VP8/VP9 + Opus).');
      }
      setSelectedFile(file);
      setVideoMeta(result.metadata);
      setThumbnailDataUrl(result.thumbnailDataUrl);
      setPreviewUrl(result.previewObjectUrl);

      if (!name.trim()) {
        setName(file.name.replace(/\.[^/.]+$/, ''));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Không thể đọc thông tin tệp video đã chọn.';
      setErrorMsg(message);
      onNotify('Lỗi đọc video', message, 'error');
    } finally {
      setIsProbing(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
  };
const handlePickVideo = async () => {
  if (!desktopBridge.getCapabilities().tauriConnected) {
    fileInputRef.current?.click();
    return;
  }

  setErrorMsg(null);
  setIsProbing(true);

  try {
    const selected = await desktopBridge.pickVideoFile();

    if (!selected.ok || !selected.data) {
      if (selected.status !== 'cancelled') {
        setErrorMsg(selected.message);
        onNotify('Không chọn được video', selected.message, 'error');
      }
      return;
    }

    const result = await desktopBridge.probeVideoPath(selected.data.path);

    if (!result.ok || !result.data) {
      setErrorMsg(result.message);
      onNotify('Không đọc được video', result.message, 'error');
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }

    setSelectedFile(null);
    setSelectedVideoPath(selected.data.path);
    setVideoMeta(result.data);
    setThumbnailDataUrl(null);

    if (!name.trim()) {
      setName(result.data.fileName.replace(/\.[^/.]+$/, ''));
    }

    onNotify(
      'Đã đọc video thành công',
      'Windows Dialog và FFprobe đã đọc thông tin video nguồn.',
      'info'
    );
  } catch (error) {
    const message = String(error);
    setErrorMsg(message);
    onNotify('Lỗi chọn video', message, 'error');
  } finally {
    setIsProbing(false);
  }
};
  const handlePickSaveFolder = async () => {
  if (desktopBridge.getCapabilities().tauriConnected) {
    const result = await desktopBridge.pickDirectory('Chọn thư mục lưu dự án');

    if (result.ok && result.data) {
      setSaveDirectory(result.data.path);
      onNotify(
        'Đã chọn thư mục lưu',
        result.data.path,
        'info'
      );
    } else if (result.status !== 'cancelled') {
      onNotify('Không chọn được thư mục', result.message, 'error');
    }

    return;
  }

  const winWithPicker = window as Window & {
    showDirectoryPicker?: (
      options?: { mode?: 'read' | 'readwrite' }
    ) => Promise<{ name: string }>;
  };

  if (typeof winWithPicker.showDirectoryPicker === 'function') {
    try {
      const dirHandle = await winWithPicker.showDirectoryPicker({
        mode: 'readwrite',
      });

      if (dirHandle?.name) {
        setSaveDirectory(dirHandle.name);
        onNotify(
          'Đã chọn thư mục lưu',
          `Đã chọn thư mục "${dirHandle.name}".`,
          'info'
        );
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        onNotify(
          'Không mở được hộp thoại thư mục',
          String(error),
          'warning'
        );
      }
    }
  } else {
    onNotify(
      'Chưa hỗ trợ chọn thư mục',
      'Bạn có thể nhập đường dẫn thư mục vào ô bên cạnh.',
      'warning'
    );
  }
};

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!selectedFile && !selectedVideoPath) || !videoMeta) {
      setErrorMsg('Vui lòng chọn một tệp video hợp lệ (MP4, MOV, MKV, AVI hoặc WebM) trước khi tạo dự án.');
      return;
    }
    if (!name.trim()) {
      setErrorMsg('Vui lòng nhập tên dự án.');
      return;
    }
    if (!saveDirectory.trim()) {
      setErrorMsg('Vui lòng nhập hoặc chọn thư mục lưu dự án.');
      return;
    }

    setErrorMsg(null);
    setIsSaving(true);
    try {
      await onCreateProject({
        name: name.trim(),
        platform,
        aspectRatio,
        saveDirectory: saveDirectory.trim(),
        videoSource: videoMeta,
        thumbnailDataUrl,
        ...(selectedFile ? { rawFile: selectedFile } : {}),
...(selectedVideoPath ? { videoPath: selectedVideoPath } : {}),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể lưu dự án mới vào IndexedDB.';
      setErrorMsg(msg);
      onNotify('Tạo dự án thất bại', msg, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto">
      <div className="pb-5 border-b border-[#262C38]">
        <h1 className="text-xl font-bold text-white">Tạo dự án mới</h1>
        <p className="mt-1 text-sm text-[#A0A8B8]">
          Import video thật từ máy tính (MP4, MOV, MKV, AVI, WebM), kiểm tra thông số thực tế và lưu dự án vào IndexedDB.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-6">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-md bg-red-500/10 border border-red-500/40 text-xs text-red-300"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Step 1: Real Video Import & Preview */}
        <section className="bg-[#15181F] border border-[#262C38] rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">1. Chọn video nguồn từ máy tính</h2>
              <p className="text-xs text-[#6C7587] mt-0.5">
                Khuyên dùng MP4 (H.264/AAC) hoặc WebM · Trình duyệt phải giải mã được video để preview và render.
              </p>
            </div>

            <button
              type="button"
              onClick={handlePickVideo}
              disabled={isProbing || isSaving}
              className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#2F81F7] hover:bg-[#256EDB] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>{selectedFile ? 'Đổi tệp video khác' : 'Chọn video từ máy tính'}</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept={SUPPORTED_VIDEO_ACCEPT}
              onChange={handleFileInputChange}
              className="sr-only"
            />
          </div>

          {/* Dropzone when no file selected yet */}
          {!selectedFile && !selectedVideoPath && !isProbing && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`border border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${
                isDragging
                  ? 'border-[#2F81F7] bg-[#2F81F7]/10'
                  : 'border-[#333B4A] bg-[#0E1014] hover:border-[#2F81F7]/70'
              }`}
            >
              <Film className="w-8 h-8 text-[#2F81F7] mx-auto mb-2.5" />
              <p className="text-sm font-medium text-white">
                Kéo thả tệp video vào đây hoặc nhấn để chọn từ máy tính
              </p>
              <p className="mt-1 text-xs text-[#6C7587] font-mono">
                MP4 · MOV · MKV · AVI · WebM
              </p>
            </div>
          )}

          {/* Probing Loading State */}
          {isProbing && (
            <div className="flex items-center justify-center gap-2.5 p-8 rounded-lg bg-[#0E1014] border border-[#262C38] text-xs text-[#A0A8B8]">
              <Loader2 className="w-4 h-4 animate-spin text-[#2F81F7]" />
              <span>Đang đọc metadata thực tế từ tệp video...</span>
            </div>
          )}

          {/* Selected Video Metadata + Real Video Preview */}
          {videoMeta && !isProbing && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
              {/* Video Preview */}
              <div className="lg:col-span-6 bg-[#0B0D11] border border-[#262C38] rounded-md overflow-hidden flex items-center justify-center min-h-[220px]">
                {videoMeta.browserPlayable && previewUrl ? (
                  <video
                    src={previewUrl}
                    controls
                    playsInline
                    className="w-full max-h-[280px] object-contain bg-black"
                  />
                ) : (
                  <div className="p-6 text-center space-y-2">
                    <Film className="w-7 h-7 text-[#F97316] mx-auto" />
                    <p className="text-xs font-medium text-[#EDF0F5]">
                      Trình duyệt không hỗ trợ phát trực tiếp định dạng {videoMeta.format}
                    </p>
                    <p className="text-[11px] text-[#6C7587] leading-relaxed">
                      Tệp đã được ghi nhận thông tin dung lượng và định dạng thật. Xem trước codec{' '}
                      {videoMeta.format} sẽ dùng FFmpeg/FFprobe khi tích hợp desktop Windows.
                    </p>
                  </div>
                )}
              </div>

              {/* Real Extracted Metadata */}
              <div className="lg:col-span-6 bg-[#0E1014] border border-[#262C38] rounded-md p-4 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-semibold text-white mb-3">
                    Thông số tệp video đã đọc thực tế
                  </p>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between gap-3">
                      <dt className="text-[#6C7587] shrink-0">Tên file</dt>
                      <dd className="font-mono text-[#EDF0F5] truncate text-right">
                        {videoMeta.fileName}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[#6C7587] shrink-0">Dung lượng</dt>
                      <dd className="font-mono text-[#EDF0F5]">
                        {formatFileSize(videoMeta.fileSizeBytes)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[#6C7587] shrink-0">Định dạng</dt>
                      <dd className="font-mono text-[#EDF0F5]">
                        {videoMeta.format} ({videoMeta.mimeType})
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[#6C7587] shrink-0">Thời lượng</dt>
                      <dd className="font-mono text-[#EDF0F5]">
                        {videoMeta.durationSec !== null
                          ? `${formatShortDuration(videoMeta.durationSec)} (${videoMeta.durationSec}s)`
                          : 'Không đọc được từ trình duyệt'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[#6C7587] shrink-0">Độ phân giải</dt>
                      <dd className="font-mono text-[#EDF0F5]">
                        {videoMeta.resolution ?? 'Không đọc được từ trình duyệt'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[#6C7587] shrink-0">FPS</dt>
                      <dd className="font-mono text-[#F97316]">
                        {videoMeta.fps !== null
                          ? `${videoMeta.fps} fps`
                          : 'Không đọc được từ trình duyệt (cần FFprobe)'}
                      </dd>
                    </div>
                  </dl>
                </div>

                <p className="mt-3 pt-2.5 border-t border-[#262C38] text-[11px] text-[#6C7587]">
                  Nếu trình duyệt không hỗ trợ đọc FPS hoặc codec (MKV/AVI), hệ thống giữ nguyên trạng thái chưa đọc được thay vì giả lập số liệu.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Step 2: Project Name & Save Directory */}
        <section className="bg-[#15181F] border border-[#262C38] rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">2. Thông tin dự án & Thư mục lưu</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="project-name"
                className="block text-xs font-medium text-[#A0A8B8] mb-1.5"
              >
                Tên dự án
              </label>
              <input
                id="project-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nhập tên dự án của bạn..."
                className="w-full px-3 py-2 text-xs bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5] placeholder-[#6C7587] focus:outline-none focus:border-[#2F81F7]"
              />
            </div>

            <div>
              <label
                htmlFor="save-dir"
                className="block text-xs font-medium text-[#A0A8B8] mb-1.5"
              >
                Thư mục lưu dự án
              </label>
              <div className="flex gap-2">
                <input
                  id="save-dir"
                  type="text"
                  value={saveDirectory}
                  onChange={(e) => setSaveDirectory(e.target.value)}
                  className="flex-1 px-3 py-2 text-xs font-mono bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5] focus:outline-none focus:border-[#2F81F7]"
                />
                <button
                  type="button"
                  onClick={handlePickSaveFolder}
                  className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#EDF0F5] bg-[#212630] hover:bg-[#2A303D] border border-[#333B4A] rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Folder className="w-3.5 h-3.5 text-[#A0A8B8]" />
                  <span>Chọn thư mục</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Step 3: Platform & Aspect Ratio */}
        <section className="bg-[#15181F] border border-[#262C38] rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">3. Nền tảng & Tỷ lệ khung hình</h2>
            <div className="flex items-center gap-1 bg-[#11141A] border border-[#262C38] rounded-md p-0.5">
              {(['YouTube', 'TikTok', 'Reels', 'Shorts'] as const).map((plat) => (
                <button
                  key={plat}
                  type="button"
                  onClick={() => {
                    setPlatform(plat);
                    setAspectRatio(plat === 'YouTube' ? '16:9' : '9:16');
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                    platform === plat
                      ? 'bg-[#2F81F7] text-white'
                      : 'text-[#A0A8B8] hover:text-white'
                  }`}
                >
                  {plat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {ASPECT_OPTIONS.map((opt) => {
              const selected = aspectRatio === opt.ratio;
              return (
                <button
                  key={opt.ratio}
                  type="button"
                  onClick={() => {
                    setAspectRatio(opt.ratio);
                    setPlatform(opt.platform);
                  }}
                  className={`p-3.5 rounded-md border text-left transition-colors ${
                    selected
                      ? 'bg-[#1D2533] border-[#2F81F7]'
                      : 'bg-[#11141A] border-[#262C38] hover:border-[#333B4A]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">{opt.label}</span>
                    {selected && <Check className="w-4 h-4 text-[#2F81F7]" />}
                  </div>
                  <p className="mt-1 text-xs font-mono text-[#F97316]">{opt.resolution}</p>
                  <p className="mt-1.5 text-[11px] text-[#A0A8B8] leading-relaxed">{opt.note}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Submit Actions */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="px-4 py-2 text-xs font-medium text-[#A0A8B8] hover:text-white bg-[#1A1E26] border border-[#262C38] rounded-md transition-colors"
          >
            Hủy bỏ
          </button>
          <button
            type="submit"
            disabled={isProbing || isSaving || !selectedFile}
            className="flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#2F81F7] hover:bg-[#256EDB] disabled:opacity-50 rounded-md transition-colors"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FolderPlus className="w-4 h-4" />
            )}
            <span>{isSaving ? 'Đang lưu vào IndexedDB...' : 'Tạo dự án & Mở Editor'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
