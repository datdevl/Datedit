import {
  AlertCircle,
  Clock,
  Database,
  Film,
  FolderPlus,
  HardDrive,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { MediaThumbnail } from '../components/MediaThumbnail';
import { ToastLevel } from '../hooks/useToast';
import { ProjectStatus, TargetPlatform, VideoProject } from '../types/project';
import { formatShortDuration } from '../utils/timecode';
import { formatDateTimeVi, formatFileSize } from '../utils/videoProbe';

interface DashboardPageProps {
  projects: VideoProject[];
  activeProjectId: string | null;
  isLoading: boolean;
  loadError: string | null;
  onRetryLoad: () => void;
  onOpenProject: (projectId: string) => void;
  onRenameProject: (projectId: string, newName: string) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onCreateNew: () => void;
  onNotify: (title: string, message: string, level?: ToastLevel) => void;
}

const STATUS_LABELS: Record<ProjectStatus, string> = {
  ready: 'Sẵn sàng',
  draft: 'Bản nháp',
  'needs-source': 'Cần chọn lại video',
};

export function DashboardPage({
  projects,
  activeProjectId,
  isLoading,
  loadError,
  onRetryLoad,
  onOpenProject,
  onRenameProject,
  onDeleteProject,
  onCreateNew,
  onNotify,
}: DashboardPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<'all' | TargetPlatform>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'created' | 'name'>('updated');

  // Rename Modal State
  const [renamingProject, setRenamingProject] = useState<VideoProject | null>(null);
  const [renameInput, setRenameInput] = useState('');
  const [isRenaming, setIsRenaming] = useState(false);

  // Delete Confirmation Modal State
  const [deletingProject, setDeletingProject] = useState<VideoProject | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = projects.filter((proj) => {
      const matchesPlatform = platformFilter === 'all' || proj.platform === platformFilter;
      const matchesQuery =
        !q ||
        proj.name.toLowerCase().includes(q) ||
        proj.videoSource.fileName.toLowerCase().includes(q) ||
        proj.platform.toLowerCase().includes(q);
      return matchesPlatform && matchesQuery;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name, 'vi');
      }
      if (sortBy === 'created') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [projects, platformFilter, searchQuery, sortBy]);

  const stats = useMemo(() => {
    const totalDurationSec = projects.reduce(
      (sum, p) => sum + (p.videoSource.durationSec ?? 0),
      0
    );
    const totalSizeBytes = projects.reduce(
      (sum, p) => sum + (p.videoSource.fileSizeBytes ?? 0),
      0
    );
    const readyCount = projects.filter((p) => p.status === 'ready').length;
    const needsSourceCount = projects.filter((p) => p.status === 'needs-source').length;
    return {
      totalDurationSec,
      totalSizeBytes,
      readyCount,
      needsSourceCount,
    };
  }, [projects]);

  const openRenameModal = (project: VideoProject) => {
    setRenamingProject(project);
    setRenameInput(project.name);
  };

  const handleConfirmRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingProject) return;
    const trimmed = renameInput.trim();
    if (!trimmed) {
      onNotify('Tên không hợp lệ', 'Vui lòng nhập tên dự án mới.', 'error');
      return;
    }
    setIsRenaming(true);
    try {
      await onRenameProject(renamingProject.id, trimmed);
      setRenamingProject(null);
    } finally {
      setIsRenaming(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingProject) return;
    setIsDeleting(true);
    try {
      await onDeleteProject(deletingProject.id);
      setDeletingProject(null);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Top Header */}
      <section className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-5 border-b border-[#262C38]">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Quản lý dự án Datedit
          </h1>
          <p className="mt-1 text-sm text-[#A0A8B8]">
            Lưu trữ dữ liệu dự án cục bộ qua IndexedDB · Tạo mới, mở, đổi tên, lọc và quản lý video nguồn thật.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onCreateNew}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#2F81F7] hover:bg-[#256EDB] rounded-md transition-colors whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4" />
            <span>Tạo dự án mới</span>
          </button>
        </div>
      </section>

      {/* Real Aggregated Statistics */}
      <section aria-label="Thống kê dự án" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#15181F] border border-[#262C38] rounded-lg p-4">
          <div className="flex items-center justify-between text-xs text-[#A0A8B8]">
            <span>Dự án đã lưu</span>
            <Film className="w-4 h-4 text-[#2F81F7]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono text-white">{projects.length}</p>
          <p className="mt-1 text-xs text-[#6C7587]">
            {stats.readyCount} sẵn sàng · {stats.needsSourceCount} cần gắn lại file
          </p>
        </div>

        <div className="bg-[#15181F] border border-[#262C38] rounded-lg p-4">
          <div className="flex items-center justify-between text-xs text-[#A0A8B8]">
            <span>Tổng thời lượng video</span>
            <Clock className="w-4 h-4 text-[#F97316]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono text-white">
            {formatShortDuration(stats.totalDurationSec)}
          </p>
          <p className="mt-1 text-xs text-[#6C7587]">Tổng hợp từ video đọc được thời lượng</p>
        </div>

        <div className="bg-[#15181F] border border-[#262C38] rounded-lg p-4">
          <div className="flex items-center justify-between text-xs text-[#A0A8B8]">
            <span>Tổng dung lượng nguồn</span>
            <HardDrive className="w-4 h-4 text-[#2F81F7]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono text-white">
            {formatFileSize(stats.totalSizeBytes)}
          </p>
          <p className="mt-1 text-xs text-[#6C7587]">Tính trên tệp video đã import</p>
        </div>

        <div className="bg-[#15181F] border border-[#262C38] rounded-lg p-4">
          <div className="flex items-center justify-between text-xs text-[#A0A8B8]">
            <span>Bộ nhớ dự án</span>
            <Database className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-base font-semibold text-white">IndexedDB</p>
          <p className="mt-1 text-xs text-[#6C7587]">Giữ dữ liệu khi tải lại trang</p>
        </div>
      </section>

      {/* Search, Platform Filter & Sort Bar */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#15181F] border border-[#262C38] rounded-md overflow-x-auto">
          {(['all', 'YouTube', 'TikTok', 'Reels', 'Shorts'] as const).map((plat) => (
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
              {plat === 'all' ? 'Tất cả nền tảng' : plat}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <select
            aria-label="Sắp xếp dự án"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'updated' | 'created' | 'name')}
            className="px-3 py-2 text-xs bg-[#15181F] border border-[#262C38] rounded-md text-[#EDF0F5] focus:outline-none focus:border-[#2F81F7]"
          >
            <option value="updated">Mới cập nhật</option>
            <option value="created">Mới tạo gần đây</option>
            <option value="name">Tên A → Z</option>
          </select>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#6C7587] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên dự án hoặc file video..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#15181F] border border-[#262C38] rounded-md text-[#EDF0F5] placeholder-[#6C7587] focus:outline-none focus:border-[#2F81F7]"
            />
          </div>
        </div>
      </section>

      {/* Main Content: Loading / Error / Empty / Project Grid */}
      <section aria-label="Danh sách dự án">
        {isLoading ? (
          <div className="bg-[#15181F] border border-[#262C38] rounded-lg p-12 flex flex-col items-center justify-center gap-3 text-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#2F81F7]" />
            <p className="text-sm font-medium text-[#EDF0F5]">
              Đang tải danh sách dự án từ IndexedDB...
            </p>
          </div>
        ) : loadError ? (
          <div className="bg-[#15181F] border border-red-500/40 rounded-lg p-8 text-center space-y-3">
            <AlertCircle className="w-7 h-7 text-red-400 mx-auto" />
            <p className="text-sm font-semibold text-white">Không thể đọc dữ liệu dự án</p>
            <p className="text-xs text-[#A0A8B8] max-w-md mx-auto">{loadError}</p>
            <button
              type="button"
              onClick={onRetryLoad}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#212630] hover:bg-[#2A303D] border border-[#333B4A] rounded-md transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Thử tải lại</span>
            </button>
          </div>
        ) : projects.length === 0 ? (
          <div className="bg-[#15181F] border border-[#262C38] rounded-lg p-12 text-center space-y-3">
            <Film className="w-9 h-9 text-[#6C7587] mx-auto" />
            <h2 className="text-base font-semibold text-white">Chưa có dự án nào</h2>
            <p className="text-xs text-[#A0A8B8] max-w-md mx-auto leading-relaxed">
              Hãy tạo dự án đầu tiên và chọn tệp video từ máy tính của bạn (MP4, MOV, MKV, AVI hoặc
              WebM). Dữ liệu dự án sẽ được lưu cục bộ trong IndexedDB.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onCreateNew}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#2F81F7] hover:bg-[#256EDB] rounded-md transition-colors"
              >
                <FolderPlus className="w-4 h-4" />
                <span>Tạo dự án đầu tiên</span>
              </button>
            </div>
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="bg-[#15181F] border border-[#262C38] rounded-lg p-10 text-center">
            <p className="text-sm font-medium text-[#EDF0F5]">Không tìm thấy dự án phù hợp</p>
            <p className="mt-1 text-xs text-[#6C7587]">
              Thử đổi bộ lọc nền tảng hoặc xóa từ khóa tìm kiếm.
            </p>
            <button
              type="button"
              onClick={() => {
                setPlatformFilter('all');
                setSearchQuery('');
              }}
              className="mt-4 px-4 py-2 text-xs font-medium text-white bg-[#212630] hover:bg-[#2A303D] border border-[#333B4A] rounded-md transition-colors"
            >
              Xóa bộ lọc
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#EDF0F5]">
                Dự án của bạn ({filteredProjects.length})
              </h2>
              <span className="text-xs text-[#6C7587]">
                Nhấn Mở Editor để làm việc với dự án
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredProjects.map((project) => {
                const isCurrent = project.id === activeProjectId;
                return (
                  <article
                    key={project.id}
                    className={`flex flex-col bg-[#15181F] border rounded-lg overflow-hidden transition-colors ${
                      isCurrent
                        ? 'border-[#2F81F7]'
                        : 'border-[#262C38] hover:border-[#333B4A]'
                    }`}
                  >
                    <div className="relative aspect-video bg-[#0E1014] overflow-hidden">
                      <MediaThumbnail
                        src={project.thumbnailDataUrl ?? undefined}
                        alt={project.videoSource.fileName}
                        className="w-full h-full"
                      />
                      <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none" />
                      <span className="absolute bottom-2 right-2 text-[11px] font-mono text-white bg-black/75 px-1.5 py-0.5 rounded">
                        {project.videoSource.durationSec !== null
                          ? formatShortDuration(project.videoSource.durationSec)
                          : project.videoSource.format}
                      </span>
                    </div>

                    <div className="flex-1 p-4 flex flex-col justify-between gap-3">
                      <div>
                        <p className="text-[11px] text-[#A0A8B8]">
                          {project.platform} · {project.aspectRatio} ·{' '}
                          <span
                            className={
                              project.status === 'ready' ? 'text-emerald-400' : 'text-[#F97316]'
                            }
                          >
                            {STATUS_LABELS[project.status]}
                          </span>
                        </p>
                        <h3 className="mt-1 text-sm font-semibold text-white line-clamp-2">
                          {project.name}
                        </h3>
                        <p className="mt-1 text-xs font-mono text-[#6C7587] truncate">
                          {project.videoSource.fileName} ·{' '}
                          {formatFileSize(project.videoSource.fileSizeBytes)}
                        </p>
                        <p className="mt-1 text-[11px] text-[#6C7587]">
                          Cập nhật: {formatDateTimeVi(project.updatedAt)}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-[#262C38] flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#A0A8B8] font-mono truncate">
                          {project.videoSource.resolution ?? project.videoSource.format}
                          {project.videoSource.fps ? ` · ${project.videoSource.fps}fps` : ''}
                        </span>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openRenameModal(project)}
                            aria-label={`Đổi tên ${project.name}`}
                            title="Đổi tên dự án"
                            className="p-1.5 rounded bg-[#1A1E26] hover:bg-[#232834] border border-[#262C38] text-[#A0A8B8] hover:text-white transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeletingProject(project)}
                            aria-label={`Xóa ${project.name}`}
                            title="Xóa dự án"
                            className="p-1.5 rounded bg-[#1A1E26] hover:bg-red-500/15 border border-[#262C38] hover:border-red-500/40 text-[#A0A8B8] hover:text-red-400 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onOpenProject(project.id)}
                            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                              isCurrent
                                ? 'bg-[#2F81F7] text-white'
                                : 'bg-[#212630] hover:bg-[#2A303D] text-[#EDF0F5]'
                            }`}
                          >
                            {isCurrent ? 'Đang mở' : 'Mở Editor'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Rename Modal */}
      {renamingProject && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
        >
          <form
            onSubmit={handleConfirmRename}
            className="w-full max-w-md bg-[#15181F] border border-[#333B4A] rounded-lg p-5 space-y-4 shadow-2xl"
          >
            <h2 id="rename-dialog-title" className="text-sm font-semibold text-white">
              Đổi tên dự án
            </h2>
            <div>
              <label htmlFor="rename-input" className="block text-xs text-[#A0A8B8] mb-1.5">
                Tên dự án mới
              </label>
              <input
                id="rename-input"
                type="text"
                autoFocus
                value={renameInput}
                onChange={(e) => setRenameInput(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#0E1014] border border-[#262C38] rounded-md text-[#EDF0F5] focus:outline-none focus:border-[#2F81F7]"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isRenaming}
                onClick={() => setRenamingProject(null)}
                className="px-3.5 py-2 text-xs font-medium text-[#A0A8B8] hover:text-white bg-[#1A1E26] border border-[#262C38] rounded-md"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isRenaming}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#2F81F7] hover:bg-[#256EDB] disabled:opacity-60 rounded-md"
              >
                {isRenaming ? 'Đang lưu...' : 'Lưu tên mới'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingProject && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
        >
          <div className="w-full max-w-md bg-[#15181F] border border-red-500/40 rounded-lg p-5 space-y-4 shadow-2xl">
            <h2 id="delete-dialog-title" className="text-sm font-semibold text-white">
              Xác nhận xóa dự án
            </h2>
            <p className="text-xs text-[#A0A8B8] leading-relaxed">
              Bạn có chắc chắn muốn xóa dự án{' '}
              <strong className="text-white">{deletingProject.name}</strong>? Toàn bộ metadata và
              dữ liệu video đã lưu trong IndexedDB cho dự án này sẽ bị xóa vĩnh viễn.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeletingProject(null)}
                className="px-3.5 py-2 text-xs font-medium text-[#A0A8B8] hover:text-white bg-[#1A1E26] border border-[#262C38] rounded-md"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-md"
              >
                {isDeleting ? 'Đang xóa...' : 'Xác nhận xóa'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
