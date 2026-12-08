/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Film, FolderPlus } from 'lucide-react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { InspectorPanel } from './components/InspectorPanel';
import { ToastContainer } from './components/ToastContainer';
import { usePlaybackTimer } from './hooks/usePlaybackTimer';
import { useToast } from './hooks/useToast';
import { DesktopShell } from './layouts/DesktopShell';
import { AiEditingPage } from './pages/AiEditingPage';
import { CaptionsPage } from './pages/CaptionsPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExportPage } from './pages/ExportPage';
import { NewProjectPage } from './pages/NewProjectPage';
import { SettingsPage } from './pages/SettingsPage';
import { StylesPage } from './pages/StylesPage';
import { VideoEditorPage } from './pages/VideoEditorPage';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_CAPTION_STYLE,
  DEFAULT_EXPORT_CONFIG,
  DEMO_TRACKS,
  VIDEO_STYLES_17,
} from './services/demoData';
import { projectStorage } from './services/projectStorage';
import { desktopBridge } from './services/bridge';
import { analyzeVideoInBrowser } from './services/browserAi';
import { CutReason, SuggestedCutSegment, TranscriptLine } from './types/ai';
import {
  CaptionSegment,
  CaptionStyleConfig,
  MediaClip,
  TimelineItem,
  TimelineTrack,
} from './types/editor';
import { NewProjectInput, ScreenId, VideoProject } from './types/project';
import { AppSettings, ExportConfig } from './types/settings';
import { probeVideoFile } from './utils/videoProbe';

function buildInitialTimelineForProject(project: VideoProject): {
  clips: MediaClip[];
  items: TimelineItem[];
} {
  const duration = project.videoSource.durationSec ?? 30;
  const clipId = `clip-${project.id}`;

  const clip: MediaClip = {
    id: clipId,
    name: project.videoSource.fileName,
    kind: 'video',
    durationSec: duration,
    resolution: project.videoSource.resolution ?? project.videoSource.format,
    fps: project.videoSource.fps ?? undefined,
    thumbnailUrl: project.thumbnailDataUrl ?? undefined,
    isDemo: false,
  };

  const videoItem: TimelineItem = {
    id: `tl-v1-${project.id}`,
    clipId,
    trackId: 'track-v1',
    kind: 'video',
    label: project.videoSource.fileName,
    startSec: 0,
    durationSec: duration,
    sourceInSec: 0,
  };

  const audioItem: TimelineItem = {
    id: `tl-a1-${project.id}`,
    clipId,
    trackId: 'track-a1',
    kind: 'audio',
    label: `Âm thanh gốc · ${project.videoSource.fileName}`,
    startSec: 0,
    durationSec: duration,
    sourceInSec: 0,
    volume: 100,
    waveformSeed: [42, 68, 55, 74, 30, 62, 80, 48, 66, 72, 35, 60, 75, 50, 64, 70, 44, 58, 69, 40],
  };

  return {
    clips: [clip],
    items: [videoItem, audioItem],
  };
}

export default function App() {
  const [activeScreen, setActiveScreen] = useState<ScreenId>('dashboard');

  // Real Persisted Projects State (IndexedDB)
  const [projects, setProjects] = useState<VideoProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [isLoadingProjects, setIsLoadingProjects] = useState<boolean>(true);
  const [projectsLoadError, setProjectsLoadError] = useState<string | null>(null);
  const [activeVideoObjectUrl, setActiveVideoObjectUrl] = useState<string | null>(null);

  // Timeline & Editor State
  const [tracks, setTracks] = useState<TimelineTrack[]>(DEMO_TRACKS);
  const [timelineItems, setTimelineItems] = useState<TimelineItem[]>([]);
  const [projectClips, setProjectClips] = useState<MediaClip[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [playheadSec, setPlayheadSec] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [showInspector, setShowInspector] = useState<boolean>(true);
 // Ngăn tự động lưu trước khi Timeline của dự án được khôi phục
const restoredProjectIdRef = useRef<string | null>(null);

  // AI results are real, project-scoped data (never prefilled with demo transcripts).
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const [suggestedCuts, setSuggestedCuts] = useState<SuggestedCutSegment[]>([]);
  const [captions, setCaptions] = useState<CaptionSegment[]>([]);
  const [captionStyle, setCaptionStyle] = useState<CaptionStyleConfig>(DEFAULT_CAPTION_STYLE);

  // Export & Settings State
  const [exportConfig, setExportConfig] = useState<ExportConfig>(DEFAULT_EXPORT_CONFIG);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);

  const { toasts, pushToast, dismissToast } = useToast();

  const loadWorkspaceFromDb = useCallback(async () => {
    setIsLoadingProjects(true);
    setProjectsLoadError(null);
    try {
      const [savedProjects, savedActiveId, savedSettings] = await Promise.all([
        projectStorage.listProjects(),
        projectStorage.getActiveProjectId(),
        projectStorage.getSettings(),
      ]);
      setProjects(savedProjects);
      if (savedSettings) setSettings(savedSettings);

      if (savedActiveId && savedProjects.some((p) => p.id === savedActiveId)) {
        setActiveProjectId(savedActiveId);
      } else if (savedProjects.length > 0) {
        setActiveProjectId(savedProjects[0].id);
      } else {
        setActiveProjectId(null);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Không thể khởi tạo cơ sở dữ liệu IndexedDB.';
      setProjectsLoadError(msg);
    } finally {
      setIsLoadingProjects(false);
    }
  }, []);

  const activeProject = useMemo(
    () => (activeProjectId ? projects.find((p) => p.id === activeProjectId) ?? null : null),
    [projects, activeProjectId]
  );

// Restore timeline & load video whenever active project changes
useEffect(() => {
  let cancelled = false;
  let createdUrl: string | null = null;

  restoredProjectIdRef.current = null;

  if (!activeProject) {
    setProjectClips([]);
    setTimelineItems([]);
    setSelectedItemId(null);
    setPlayheadSec(0);
    setActiveVideoObjectUrl(null);
    setTranscript([]);
    setSuggestedCuts([]);
    setCaptions([]);
    setIsPlaying(false);
    return;
  }

  const restoreProject = async () => {
    const { clips, items } = buildInitialTimelineForProject(activeProject);
    const savedState = activeProject.editorState;

    if (cancelled) return;
    setTranscript(activeProject.aiState?.transcript ?? []);
    setSuggestedCuts(activeProject.aiState?.suggestedCuts ?? []);
    setCaptions(activeProject.aiState?.captions ?? []);
    setCaptionStyle(activeProject.captionStyle ?? DEFAULT_CAPTION_STYLE);

    setProjectClips(clips);
    setTimelineItems(
      savedState?.timelineItems?.length
        ? savedState.timelineItems
        : items
    );

    setTracks(
      savedState?.tracks?.length
        ? savedState.tracks
        : DEMO_TRACKS
    );

    const restoredItems = savedState?.timelineItems?.length
      ? savedState.timelineItems
      : items;

    const restoredSelection = savedState?.selectedItemId;

    setSelectedItemId(
      restoredSelection &&
      restoredItems.some((item) => item.id === restoredSelection)
        ? restoredSelection
        : restoredItems[0]?.id ?? null
    );

    setPlayheadSec(
      Math.max(0, savedState?.playheadSec ?? 0)
    );

    setIsPlaying(false);

    try {
      if (activeProject.videoSource.previewPath) {
        setActiveVideoObjectUrl(convertFileSrc(activeProject.videoSource.previewPath));
      } else {
        const blob = await projectStorage.getProjectVideoBlob(activeProject.id);

        if (cancelled) return;

        if (blob) {
          createdUrl = URL.createObjectURL(blob);
          setActiveVideoObjectUrl(createdUrl);
        } else {
          setActiveVideoObjectUrl(null);
        }
      }
    } catch {
      if (!cancelled) {
        setActiveVideoObjectUrl(null);
      }
    }

    if (!cancelled) {
      restoredProjectIdRef.current = activeProject.id;
    }
  };

  void restoreProject();

  return () => {
    cancelled = true;

    if (createdUrl) {
      URL.revokeObjectURL(createdUrl);
    }
  };
}, [activeProject?.id]);

// Automatically save editor state when timeline changes
useEffect(() => {
  if (!activeProject) return;

  // Chỉ lưu sau khi dự án đã khôi phục xong
  if (restoredProjectIdRef.current !== activeProject.id) return;

  const timeoutId = window.setTimeout(async () => {
    try {
      const updatedProject: VideoProject = {
        ...activeProject,
        updatedAt: new Date().toISOString(),
        editorState: {
          timelineItems,
          tracks,
          selectedItemId,
          playheadSec,
        },
        aiState: {
          transcript,
          suggestedCuts,
          captions,
        },
        captionStyle,
      };

      await projectStorage.saveProject(updatedProject);

      setProjects((previous) =>
        previous.map((project) =>
          project.id === updatedProject.id
            ? updatedProject
            : project
        )
      );
    } catch (error) {
      console.error('Không thể tự động lưu Timeline:', error);
    }
  }, 700);

  return () => window.clearTimeout(timeoutId);
}, [
  activeProject?.id,
  timelineItems,
  tracks,
  selectedItemId,
  playheadSec,
  transcript,
  suggestedCuts,
  captions,
  captionStyle,
]);

  const totalDurationSec = useMemo(() => {
    if (!activeProject) return 0;
    return Math.max(
      activeProject.videoSource.durationSec ?? 0,
      ...timelineItems.map((item) => item.startSec + item.durationSec),
      10
    );
  }, [activeProject, timelineItems]);

  const handleStopPlayback = useCallback(() => {
    setIsPlaying(false);
  }, []);

  // Only run fallback timer when HTML5 <video> element is NOT actively driving timeUpdate
  const useFallbackTimer =
    isPlaying &&
    !((activeProject?.videoSource.browserPlayable || activeProject?.videoSource.previewPath) && Boolean(activeVideoObjectUrl));

  usePlaybackTimer({
    isPlaying: useFallbackTimer,
    durationSec: totalDurationSec,
    onTick: setPlayheadSec,
    onStop: handleStopPlayback,
  });

  const handleUpdateSettings = async (next: AppSettings) => {
    try {
      await projectStorage.saveSettings(next);
      setSettings(next);
      pushToast('Đã lưu cài đặt', 'Tùy chọn Datedit đã được lưu vào IndexedDB.', 'info');
    } catch (error) {
      pushToast('Không lưu được cài đặt', error instanceof Error ? error.message : String(error), 'error');
    }
  };

  const handleOpenProject = async (projectId: string) => {
    setActiveProjectId(projectId);
    setPlayheadSec(0);
    setIsPlaying(false);
    await projectStorage.setActiveProjectId(projectId);
    setActiveScreen('editor');
  };

  const handleCreateProject = async (input: NewProjectInput) => {
    const nowIso = new Date().toISOString();
    const projectId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `proj-${crypto.randomUUID()}`
        : `proj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const blobResult = input.rawFile
  ? await projectStorage.saveProjectVideoBlob(projectId, input.rawFile)
  : {
      ok: false,
      errorMessage: 'Video được quản lý bằng đường dẫn Windows.',
    };

const hasNativeVideoPath = Boolean(input.videoPath || input.videoSource.windowsPath);
const projectReady = blobResult.ok || hasNativeVideoPath;

    const newProject: VideoProject = {
      id: projectId,
      name: input.name,
      createdAt: nowIso,
      updatedAt: nowIso,
      videoSource: {
        ...input.videoSource,
        storedInIndexedDb: blobResult.ok,
      },
      platform: input.platform,
      aspectRatio: input.aspectRatio,
      saveDirectory: input.saveDirectory,
      status: projectReady ? 'ready' : 'needs-source',
      thumbnailDataUrl: input.thumbnailDataUrl,
    };

    let projectToSave = newProject;
    let previewWarning: string | null = null;
    if (input.videoPath && desktopBridge.getCapabilities().tauriConnected) {
      const preview = await desktopBridge.createPreviewProxy(input.videoPath, projectId);
      if (preview.ok && preview.data) {
        projectToSave = {
          ...newProject,
          videoSource: {
            ...newProject.videoSource,
            previewPath: preview.data.path,
            browserPlayable: true,
          },
        };
      } else {
        previewWarning = preview.message;
      }
    }

    await projectStorage.saveProject(projectToSave);
    await projectStorage.setActiveProjectId(projectId);

    setProjects((prev) => [projectToSave, ...prev]);
    setActiveProjectId(projectId);
    setPlayheadSec(0);
    setIsPlaying(false);
    setActiveScreen('editor');

    if (blobResult.ok) {
  pushToast(
    'Đã tạo và lưu dự án',
    `Dự án "${projectToSave.name}" đã được lưu video vào IndexedDB.`,
    'info'
  );
} else if (hasNativeVideoPath) {
  pushToast(
    'Đã tạo dự án Desktop',
    `Đã ghi nhận video nguồn: ${input.videoSource.fileName}. ${projectToSave.videoSource.previewPath ? "Đã tạo preview để phát video trên Timeline." : "Đường dẫn: " + (input.videoPath ?? input.videoSource.windowsPath)}`,
    'info'
  );
} else {
  pushToast(
    'Đã lưu metadata dự án (Chưa lưu được video)',
    blobResult.errorMessage ?? 'Không thể lưu video vào IndexedDB.',
    'warning'
  );
}
if (previewWarning) {
  pushToast('Chưa tạo được preview video', previewWarning, 'warning');
}
  };

  const handleRenameProject = async (projectId: string, newName: string) => {
    try {
      const updated = await projectStorage.renameProject(projectId, newName);
      setProjects((prev) => prev.map((p) => (p.id === projectId ? updated : p)));
      pushToast('Đã đổi tên dự án', `Tên mới: "${updated.name}".`, 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể đổi tên dự án.';
      pushToast('Đổi tên thất bại', msg, 'error');
      throw err;
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    try {
      const deleted = projects.find((p) => p.id === projectId);
      await projectStorage.deleteProject(projectId);
      setProjects((prev) => {
        const remaining = prev.filter((p) => p.id !== projectId);
        if (activeProjectId === projectId) {
          const nextId = remaining[0]?.id ?? null;
          setActiveProjectId(nextId);
          void projectStorage.setActiveProjectId(nextId);
        }
        return remaining;
      });
      pushToast(
        'Đã xóa dự án',
        deleted ? `Đã xóa "${deleted.name}" khỏi IndexedDB.` : 'Đã xóa dự án.',
        'info'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể xóa dự án.';
      pushToast('Xóa dự án thất bại', msg, 'error');
      throw err;
    }
  };

  const handleRelinkVideoFile = async (file: File) => {
    if (!activeProject) return;
    try {
      const probed = await probeVideoFile(file);
      const blobResult = await projectStorage.saveProjectVideoBlob(activeProject.id, file);
      const updated: VideoProject = {
        ...activeProject,
        updatedAt: new Date().toISOString(),
        videoSource: {
          ...probed.metadata,
          storedInIndexedDb: blobResult.ok,
        },
        status: blobResult.ok ? 'ready' : 'needs-source',
        thumbnailDataUrl: probed.thumbnailDataUrl ?? activeProject.thumbnailDataUrl,
      };
      await projectStorage.saveProject(updated);
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setActiveVideoObjectUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return probed.previewObjectUrl;
      });
      pushToast(
        'Đã gắn lại tệp video',
        `Đã cập nhật video nguồn "${file.name}" cho dự án.`,
        blobResult.ok ? 'info' : 'warning'
      );
    } catch {
      pushToast('Gắn lại video thất bại', 'Không thể đọc tệp video đã chọn.', 'error');
    }
  };

  const handleMoveTimelineItem = (itemId: string, startSec: number) => {
    const item = timelineItems.find((entry) => entry.id === itemId);
    if (!item) return;

    const track = tracks.find((entry) => entry.id === item.trackId);
    if (track?.locked) return;

    const safeStartSec = Number(Math.max(0, startSec).toFixed(2));

    setTimelineItems((prev) =>
      prev.map((entry) =>
        entry.id === itemId ? { ...entry, startSec: safeStartSec } : entry
      )
    );
  };

  const handleTrimTimelineItem = (
    itemId: string,
    edge: 'left' | 'right',
    deltaSec: number,
    original: Pick<TimelineItem, 'startSec' | 'durationSec' | 'sourceInSec'>
  ) => {
    const item = timelineItems.find((entry) => entry.id === itemId);
    if (!item) return;

    const track = tracks.find((entry) => entry.id === item.trackId);
    if (track?.locked) return;

    const sourceDuration =
      projectClips.find((clip) => clip.id === item.clipId)?.durationSec ??
      (original.sourceInSec + original.durationSec);

    const minDuration = 0.1;
    const roundedDelta = Number(deltaSec.toFixed(2));

    let nextStart = original.startSec;
    let nextDuration = original.durationSec;
    let nextSourceIn = original.sourceInSec;

    if (edge === 'left') {
      const minDelta = Math.max(-original.sourceInSec, -original.startSec);
      const maxDelta = original.durationSec - minDuration;
      const safeDelta = Math.max(minDelta, Math.min(maxDelta, roundedDelta));

      nextStart = Math.max(0, original.startSec + safeDelta);
      nextDuration = original.durationSec - safeDelta;
      nextSourceIn = original.sourceInSec + safeDelta;
    } else {
      const minDelta = minDuration - original.durationSec;
      const maxDelta = sourceDuration - original.sourceInSec - original.durationSec;
      const safeDelta = Math.max(minDelta, Math.min(maxDelta, roundedDelta));

      nextDuration = original.durationSec + safeDelta;
    }

    setTimelineItems((prev) =>
      prev.map((entry) =>
        entry.id === itemId
          ? {
              ...entry,
              startSec: Number(nextStart.toFixed(2)),
              durationSec: Number(nextDuration.toFixed(2)),
              sourceInSec: Number(nextSourceIn.toFixed(2)),
            }
          : entry
      )
    );
  };

  const handleSplitAtPlayhead = () => {
    const target = timelineItems.find(
      (item) =>
        (selectedItemId ? item.id === selectedItemId : true) &&
        playheadSec > item.startSec + 0.5 &&
        playheadSec < item.startSec + item.durationSec - 0.5
    );

    const fallbackTarget =
      target ??
      timelineItems.find(
        (item) =>
          playheadSec > item.startSec + 0.5 && playheadSec < item.startSec + item.durationSec - 0.5
      );

    if (!fallbackTarget) {
      pushToast(
        'Không thể tách clip tại vị trí hiện tại',
        'Di chuyển Playhead vào giữa một clip (cách hai đầu ít nhất 0.5 giây) để tách trên Timeline.',
        'warning'
      );
      return;
    }

    const leftDuration = Number((playheadSec - fallbackTarget.startSec).toFixed(2));
    const rightDuration = Number((fallbackTarget.durationSec - leftDuration).toFixed(2));

    const leftItem: TimelineItem = {
      ...fallbackTarget,
      durationSec: leftDuration,
    };
    const rightItem: TimelineItem = {
      ...fallbackTarget,
      id: `${fallbackTarget.id}-split-${Date.now()}`,
      label: `${fallbackTarget.label} (Phần 2)`,
      startSec: Number(playheadSec.toFixed(2)),
      durationSec: rightDuration,
      sourceInSec: fallbackTarget.sourceInSec + leftDuration,
    };

    setTimelineItems((prev) =>
      prev.flatMap((item) => (item.id === fallbackTarget.id ? [leftItem, rightItem] : [item]))
    );
    setSelectedItemId(rightItem.id);
    pushToast(
      'Đã tách clip trên Timeline',
      `Tách "${fallbackTarget.label}" tại mốc ${playheadSec.toFixed(1)}s.`,
      'info'
    );
  };

  const handleToggleTrackMute = (trackId: string) => {
    setTracks((prev) => prev.map((t) => (t.id === trackId ? { ...t, muted: !t.muted } : t)));
  };

  const handleToggleTrackLock = (trackId: string) => {
    setTracks((prev) => prev.map((t) => (t.id === trackId ? { ...t, locked: !t.locked } : t)));
  };

  const handleToggleTrackVisible = (trackId: string) => {
    setTracks((prev) => prev.map((t) => (t.id === trackId ? { ...t, visible: !t.visible } : t)));
  };

  const handleUpdateItemVolume = (itemId: string, volume: number) => {
    setTimelineItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, volume } : item))
    );
  };

  const handleRunAiAnalysis = async () => {
    if (!activeProject || !activeVideoObjectUrl) {
      pushToast('Chưa có video nguồn', 'Hãy import video vào dự án trước khi chạy AI.', 'warning');
      return;
    }
    try {
      const result = await analyzeVideoInBrowser(
        activeVideoObjectUrl,
        settings.language,
        (message) => pushToast('Đang phân tích AI', message, 'info')
      );
      setTranscript(result.transcript);
      setSuggestedCuts(result.suggestedCuts);
      pushToast(
        'Phân tích AI hoàn tất',
        `${result.transcript.length} đoạn transcript · ${result.suggestedCuts.length} đề xuất cắt. ${result.warnings.join(' ')}`,
        'info'
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      pushToast('Phân tích AI thất bại', message, 'error');
    }
  };

  const handleGenerateCaptions = () => {
    if (transcript.length === 0) {
      pushToast('Chưa có transcript', 'Hãy chạy Phân tích AI trước khi tạo phụ đề tự động.', 'warning');
      return;
    }
    const generated: CaptionSegment[] = transcript.map((line) => ({
      id: `caption-${line.id}`,
      startSec: line.startSec,
      endSec: line.endSec,
      text: line.text,
      speaker: line.speaker,
      isDemo: false,
    }));
    setCaptions(generated);
    pushToast('Đã tạo phụ đề', `Đã tạo ${generated.length} dòng phụ đề từ kết quả WhisperX.`, 'info');
  };

  const handleApplySuggestedCuts = () => {
    const selected = suggestedCuts
      .filter((cut) => cut.selectedForRemoval && cut.endSec > cut.startSec)
      .sort((a, b) => a.startSec - b.startSec);
    if (selected.length === 0) {
      pushToast('Chưa chọn đoạn cần xóa', 'Chọn ít nhất một khoảng lặng hoặc từ đệm trước khi áp dụng.', 'warning');
      return;
    }

    const mainVideo = timelineItems
      .filter((item) => item.kind === 'video' && item.trackId === 'track-v1')
      .sort((a, b) => a.startSec - b.startSec);
    if (mainVideo.length === 0 || mainVideo.some((item) => item.clipId !== mainVideo[0].clipId)) {
      pushToast('Timeline không tương thích', 'Áp dụng cắt AI hiện hỗ trợ track video chính từ cùng một nguồn.', 'warning');
      return;
    }

    const rebuildTrack = (items: TimelineItem[]) => {
      let timelineCursor = 0;
      const rebuilt: TimelineItem[] = [];
      for (const item of items) {
        const sourceStart = item.sourceInSec;
        const sourceEnd = sourceStart + item.durationSec;
        let sourceCursor = sourceStart;
        const relevantCuts = selected.filter(
          (cut) => cut.endSec > sourceStart && cut.startSec < sourceEnd
        );
        const kept: Array<{ start: number; end: number }> = [];
        for (const cut of relevantCuts) {
          const cutStart = Math.max(sourceStart, cut.startSec);
          const cutEnd = Math.min(sourceEnd, cut.endSec);
          if (cutStart > sourceCursor + 0.02) kept.push({ start: sourceCursor, end: cutStart });
          sourceCursor = Math.max(sourceCursor, cutEnd);
        }
        if (sourceCursor < sourceEnd - 0.02) {
          kept.push({ start: sourceCursor, end: sourceEnd });
        }
        for (let index = 0; index < kept.length; index += 1) {
          const segment = kept[index];
          const duration = segment.end - segment.start;
          rebuilt.push({
            ...item,
            id: index === 0 ? item.id : `${item.id}-ai-${Date.now()}-${index}`,
            label: index === 0 ? item.label : `${item.label} (AI ${index + 1})`,
            startSec: Number(timelineCursor.toFixed(3)),
            sourceInSec: Number(segment.start.toFixed(3)),
            durationSec: Number(duration.toFixed(3)),
          });
          timelineCursor += duration;
        }
      }
      return rebuilt;
    };

    const mainAudio = timelineItems
      .filter((item) => item.kind === 'audio' && item.trackId === 'track-a1')
      .sort((a, b) => a.startSec - b.startSec);
    const rebuiltVideo = rebuildTrack(mainVideo);
    const rebuiltAudio = rebuildTrack(mainAudio);
    if (rebuiltVideo.length === 0) {
      pushToast('Không thể áp dụng cắt AI', 'Các đoạn được chọn sẽ xóa toàn bộ video. Hãy bỏ chọn một số đoạn.', 'warning');
      return;
    }

    setTimelineItems((previous) => [
      ...previous.filter((item) => !(
        (item.kind === 'video' && item.trackId === 'track-v1') ||
        (item.kind === 'audio' && item.trackId === 'track-a1')
      )),
      ...rebuiltVideo,
      ...rebuiltAudio,
    ]);
    setSelectedItemId(rebuiltVideo[0]?.id ?? null);
    setPlayheadSec(0);
    setSuggestedCuts((previous) => previous.map((cut) => ({ ...cut, selectedForRemoval: false })));
    pushToast('Đã áp dụng các đoạn cắt AI', `Đã loại bỏ ${selected.length} đoạn khỏi video và âm thanh gốc. Kiểm tra Timeline trước khi xuất.`, 'info');
  };

  const handleToggleCutSelection = (cutId: string) => {
    setSuggestedCuts((prev) =>
      prev.map((cut) =>
        cut.id === cutId ? { ...cut, selectedForRemoval: !cut.selectedForRemoval } : cut
      )
    );
  };

  const handleSelectAllByReason = (reason: CutReason | 'all', selected: boolean) => {
    setSuggestedCuts((prev) =>
      prev.map((cut) =>
        reason === 'all' || cut.reason === reason
          ? { ...cut, selectedForRemoval: selected }
          : cut
      )
    );
  };

  const handleJumpToEditorTime = (sec: number) => {
    setPlayheadSec(sec);
    setIsPlaying(false);
    setActiveScreen('editor');
  };

  const handleUpdateCaption = (id: string, patch: Partial<CaptionSegment>) => {
    setCaptions((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const handleAddCaption = () => {
    const lastEnd = captions.length > 0 ? captions[captions.length - 1].endSec : 0;
    const newCap: CaptionSegment = {
      id: `cap-${Date.now()}`,
      startSec: Number((lastEnd + 0.3).toFixed(1)),
      endSec: Number((lastEnd + 3.0).toFixed(1)),
      text: 'Nội dung phụ đề mới...',
      isDemo: false,
    };
    setCaptions((prev) => [...prev, newCap]);
  };

  const handleDeleteCaption = (id: string) => {
    setCaptions((prev) => prev.filter((c) => c.id !== id));
  };

  const handleApplyStyle = async (styleId: string) => {
    if (!activeProject) {
      pushToast('Chưa có dự án đang mở', 'Vui lòng tạo hoặc mở một dự án trước khi áp dụng phong cách dựng video.', 'warning');
      return;
    }
    const style = VIDEO_STYLES_17.find((item) => item.id === styleId);
    if (!style) {
      pushToast('Không tìm thấy preset', 'Preset phong cách này không còn tồn tại.', 'error');
      return;
    }

    const isShortForm = style.platform === 'TikTok' || style.platform === 'Shorts' || style.platform === 'Reels';
    const captionCentered = /trung tâm|giữa|căn giữa/i.test(style.captionPreset);
    const nextCaptionStyle: CaptionStyleConfig = {
      ...captionStyle,
      fontFamily: 'Arial',
      fontSizePx: isShortForm ? 48 : 32,
      fontWeight: /mảnh|thanh lịch/i.test(style.captionPreset) ? '500' : '700',
      textColor: '#FFFFFF',
      highlightColor: style.previewAccent === 'orange' ? '#F97316' : '#2F81F7',
      backgroundColor: '#000000',
      backgroundOpacity: 0.58,
      position: captionCentered ? 'center' : 'bottom',
      uppercase: false,
      strokeWidth: 2,
    };
    setCaptionStyle(nextCaptionStyle);

    const updated: VideoProject = {
      ...activeProject,
      appliedStyleId: styleId,
      captionStyle: nextCaptionStyle,
      updatedAt: new Date().toISOString(),
    };
    try {
      await projectStorage.saveProject(updated);
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      pushToast(
        `Đã áp dụng phong cách: ${style.name}`,
        `Đã cập nhật kiểu phụ đề (${isShortForm ? '48px' : '32px'} · ${captionCentered ? 'giữa' : 'dưới'}), màu nhấn và lưu preset vào dự án. Nhịp cắt và màu video vẫn cần chỉnh riêng.`,
        'info'
      );
    } catch {
      pushToast('Lưu phong cách thất bại', 'Không thể cập nhật dự án vào IndexedDB.', 'error');
    }
  };

  const selectedItem = useMemo(
    () => timelineItems.find((i) => i.id === selectedItemId) ?? null,
    [timelineItems, selectedItemId]
  );

  const activeStyle = useMemo(
    () =>
      activeProject?.appliedStyleId
        ? VIDEO_STYLES_17.find((s) => s.id === activeProject.appliedStyleId)
        : undefined,
    [activeProject?.appliedStyleId]
  );

  const inspectorSupportsScreen =
    activeScreen === 'editor' || activeScreen === 'ai-editing' || activeScreen === 'captions';

  const renderNoProjectState = (title: string) => (
    <div className="max-w-xl mx-auto mt-12 bg-[#15181F] border border-[#262C38] rounded-lg p-8 text-center space-y-3">
      <Film className="w-8 h-8 text-[#6C7587] mx-auto" />
      <h2 className="text-base font-semibold text-white">{title}</h2>
      <p className="text-xs text-[#A0A8B8] leading-relaxed">
        Hiện chưa có dự án nào được chọn. Hãy tạo dự án mới hoặc mở một dự án đã lưu từ Dashboard.
      </p>
      <div className="pt-2 flex items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={() => setActiveScreen('dashboard')}
          className="px-4 py-2 text-xs font-medium text-[#EDF0F5] bg-[#212630] hover:bg-[#2A303D] border border-[#333B4A] rounded-md transition-colors"
        >
          Về Dashboard
        </button>
        <button
          type="button"
          onClick={() => setActiveScreen('new-project')}
          className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2F81F7] hover:bg-[#256EDB] rounded-md transition-colors"
        >
          <FolderPlus className="w-3.5 h-3.5" />
          <span>Tạo dự án mới</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <DesktopShell
        activeScreen={activeScreen}
        onNavigate={(screen) => {
          setIsPlaying(false);
          setActiveScreen(screen);
        }}
        activeProject={activeProject}
        playheadSec={playheadSec}
        showInspector={inspectorSupportsScreen && showInspector}
        onToggleInspector={
          inspectorSupportsScreen ? () => setShowInspector((v) => !v) : undefined
        }
        inspectorContent={
          <InspectorPanel
            project={activeProject}
            selectedItem={selectedItem}
            activeStyle={activeStyle}
            suggestedCuts={suggestedCuts}
            onUpdateItemVolume={handleUpdateItemVolume}
          />
        }
      >
        {activeScreen === 'dashboard' && (
          <DashboardPage
            projects={projects}
            activeProjectId={activeProjectId}
            isLoading={isLoadingProjects}
            loadError={projectsLoadError}
            onRetryLoad={() => void loadWorkspaceFromDb()}
            onOpenProject={(id) => void handleOpenProject(id)}
            onRenameProject={handleRenameProject}
            onDeleteProject={handleDeleteProject}
            onCreateNew={() => setActiveScreen('new-project')}
            onNotify={pushToast}
          />
        )}

        {activeScreen === 'new-project' && (
          <NewProjectPage
            onCreateProject={handleCreateProject}
            onCancel={() => setActiveScreen('dashboard')}
            onNotify={pushToast}
          />
        )}

        {activeScreen === 'editor' &&
          (activeProject ? (
            <VideoEditorPage
              project={activeProject}
              videoObjectUrl={activeVideoObjectUrl}
              clips={projectClips}
              tracks={tracks}
              timelineItems={timelineItems}
              suggestedCuts={suggestedCuts}
              captions={captions}
              captionStyle={captionStyle}
              playheadSec={playheadSec}
              isPlaying={isPlaying}
              selectedItemId={selectedItemId}
              onTogglePlay={() => setIsPlaying((p) => !p)}
              onPlayStateChange={setIsPlaying}
              onSeek={(sec) => setPlayheadSec(sec)}
              onTimeUpdateFromVideo={(sec) => setPlayheadSec(sec)}
              onSelectItem={setSelectedItemId}
              onToggleTrackMute={handleToggleTrackMute}
              onToggleTrackLock={handleToggleTrackLock}
              onToggleTrackVisible={handleToggleTrackVisible}
              onSplitAtPlayhead={handleSplitAtPlayhead}
              onMoveItem={handleMoveTimelineItem}
              onTrimItem={handleTrimTimelineItem}
              onRelinkVideoFile={handleRelinkVideoFile}
              onNavigate={setActiveScreen}
              onNotify={pushToast}
            />
          ) : (
            renderNoProjectState('Chưa có dự án để mở Video Editor')
          ))}

        {activeScreen === 'ai-editing' &&
          (activeProject ? (
            <AiEditingPage
              project={activeProject}
              transcript={transcript}
              suggestedCuts={suggestedCuts}
              onToggleCutSelection={handleToggleCutSelection}
              onSelectAllByReason={handleSelectAllByReason}
              onJumpToEditorTime={handleJumpToEditorTime}
              onAnalyze={handleRunAiAnalysis}
              onApplyCuts={handleApplySuggestedCuts}
              onNotify={pushToast}
            />
          ) : (
            renderNoProjectState('Chưa có dự án cho AI Editing')
          ))}

        {activeScreen === 'captions' &&
          (activeProject ? (
            <CaptionsPage
              project={activeProject}
              captions={captions}
              captionStyle={captionStyle}
              onUpdateCaption={handleUpdateCaption}
              onAddCaption={handleAddCaption}
              onDeleteCaption={handleDeleteCaption}
              onUpdateStyle={(patch) => setCaptionStyle((prev) => ({ ...prev, ...patch }))}
              onGenerateCaptions={handleGenerateCaptions}
              onNotify={pushToast}
            />
          ) : (
            renderNoProjectState('Chưa có dự án cho Phụ đề')
          ))}

        {activeScreen === 'styles' && (
          <StylesPage
            styles={VIDEO_STYLES_17}
            activeStyleId={activeProject?.appliedStyleId}
            onApplyStyle={(styleId) => void handleApplyStyle(styleId)}
            onNotify={pushToast}
          />
        )}

        {activeScreen === 'export' &&
          (activeProject ? (
            <ExportPage
              project={activeProject}
              videoObjectUrl={activeVideoObjectUrl}
              captions={captions}
              captionStyle={captionStyle}
              timelineItems={timelineItems}
              tracks={tracks}
              exportConfig={exportConfig}
              onUpdateConfig={(patch) => setExportConfig((prev) => ({ ...prev, ...patch }))}
              onNotify={pushToast}
            />
          ) : (
            renderNoProjectState('Chưa có dự án để Xuất video')
          ))}

        {activeScreen === 'settings' && (
          <SettingsPage
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onNotify={pushToast}
          />
        )}
      </DesktopShell>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
