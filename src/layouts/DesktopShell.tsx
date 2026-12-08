import {
  Captions,
  Download,
  Film,
  FolderPlus,
  LayoutDashboard,
  Menu,
  PanelRightClose,
  PanelRightOpen,
  Settings,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import { desktopBridge } from '../services/bridge';
import { ScreenId, VideoProject } from '../types/project';
import { formatTimecode } from '../utils/timecode';

interface NavItem {
  id: ScreenId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'new-project', label: 'Tạo dự án mới', icon: FolderPlus },
  { id: 'editor', label: 'Video Editor', icon: Film },
  { id: 'ai-editing', label: 'AI Editing', icon: Sparkles },
  { id: 'captions', label: 'Phụ đề', icon: Captions },
  { id: 'styles', label: 'Phong cách (17)', icon: Sliders },
  { id: 'export', label: 'Xuất video', icon: Download },
  { id: 'settings', label: 'Cài đặt', icon: Settings },
];

interface DesktopShellProps {
  activeScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  activeProject: VideoProject | null;
  playheadSec: number;
  showInspector: boolean;
  onToggleInspector?: () => void;
  inspectorContent?: React.ReactNode;
  children: React.ReactNode;
}

export function DesktopShell({
  activeScreen,
  onNavigate,
  activeProject,
  playheadSec,
  showInspector,
  onToggleInspector,
  inspectorContent,
  children,
}: DesktopShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const capabilities = desktopBridge.getCapabilities();
  const activeNav = NAV_ITEMS.find((n) => n.id === activeScreen) ?? NAV_ITEMS[0];

  const handleSelectNav = (id: ScreenId) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0E1014] text-[#EDF0F5]">
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Sidebar (Desktop fixed + Mobile Drawer) */}
        <aside
          aria-label="Điều hướng chính"
          className="hidden lg:flex w-60 shrink-0 flex-col bg-[#13161D] border-r border-[#262C38]"
        >
          {/* Brand Header */}
          <div className="h-14 px-4 flex items-center justify-between border-b border-[#262C38]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-md bg-[#2F81F7] flex items-center justify-center shrink-0">
                <Film className="w-4 h-4 text-white" />
              </div>
              <div className="min-w-0">
                <span className="block text-sm font-bold tracking-tight text-white whitespace-nowrap">
                  Datedit
                </span>
                <span className="block text-[11px] text-[#6C7587] whitespace-nowrap">
                  Đạt Lê IT · Windows x64
                </span>
              </div>
            </div>
          </div>

          {/* Nav Links */}
          <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-[13px] font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#212630] text-white border border-[#333B4A]'
                      : 'text-[#A0A8B8] hover:text-[#EDF0F5] hover:bg-[#191D26] border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[#2F81F7]' : 'text-[#6C7587]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Active Project Summary in Sidebar */}
          <div className="p-3 border-t border-[#262C38] bg-[#11141A]">
            <p className="text-[11px] font-medium text-[#6C7587]">Dự án đang mở</p>
            {activeProject ? (
              <>
                <p className="mt-1 text-xs font-semibold text-[#EDF0F5] truncate">
                  {activeProject.name}
                </p>
                <p className="mt-1 text-[11px] text-[#A0A8B8] font-mono">
                  {activeProject.aspectRatio} ·{' '}
                  {activeProject.videoSource.fps
                    ? `${activeProject.videoSource.fps}fps`
                    : activeProject.videoSource.format}{' '}
                  · {activeProject.platform}
                </p>
              </>
            ) : (
              <p className="mt-1 text-xs text-[#A0A8B8]">Chưa chọn dự án</p>
            )}
          </div>
        </aside>

        {/* Responsive Drawer Sidebar for narrow Windows / tablet viewports */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            <div
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/60"
              aria-hidden="true"
            />
            <aside className="relative z-50 w-64 bg-[#13161D] border-r border-[#262C38] flex flex-col">
              <div className="h-14 px-4 flex items-center justify-between border-b border-[#262C38]">
                <span className="text-sm font-bold text-white">Datedit · Đạt Lê IT</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Đóng menu"
                  className="p-1.5 rounded text-[#A0A8B8] hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeScreen === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectNav(item.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-[13px] font-medium transition-colors ${
                        isActive
                          ? 'bg-[#212630] text-white border border-[#333B4A]'
                          : 'text-[#A0A8B8] hover:text-[#EDF0F5] hover:bg-[#191D26]'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[#2F81F7]' : 'text-[#6C7587]'
                        }`}
                      />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </aside>
          </div>
        )}

        {/* Main Column: Header + Workspace + Optional Right Panel */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Top Header */}
          <header className="h-14 shrink-0 px-4 lg:px-6 flex items-center justify-between gap-4 bg-[#13161D] border-b border-[#262C38]">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Mở menu điều hướng"
                className="lg:hidden p-2 rounded-md text-[#A0A8B8] hover:text-white hover:bg-[#1C2029]"
              >
                <Menu className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2 min-w-0 text-sm">
                <span className="font-semibold text-white whitespace-nowrap">
                  {activeNav.label}
                </span>
                {activeProject && (
                  <>
                    <span className="text-[#6C7587] hidden sm:inline">/</span>
                    <span className="text-[#A0A8B8] truncate hidden sm:inline max-w-[320px]">
                      {activeProject.name}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {onToggleInspector && (
                <button
                  type="button"
                  onClick={onToggleInspector}
                  className="hidden xl:flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#A0A8B8] hover:text-white bg-[#1A1E26] border border-[#262C38] rounded-md transition-colors whitespace-nowrap"
                >
                  {showInspector ? (
                    <PanelRightClose className="w-3.5 h-3.5" />
                  ) : (
                    <PanelRightOpen className="w-3.5 h-3.5" />
                  )}
                  <span>Thuộc tính</span>
                </button>
              )}

              {activeScreen !== 'export' && (
                <button
                  type="button"
                  onClick={() => onNavigate('export')}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#2F81F7] hover:bg-[#256EDB] rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Xuất video</span>
                </button>
              )}
            </div>
          </header>

          {/* Workspace + Right Inspector */}
          <div className="flex-1 flex min-h-0 overflow-hidden">
            <main className="flex-1 overflow-y-auto p-4 lg:p-6 min-w-0">{children}</main>

            {showInspector && inspectorContent && (
              <aside
                aria-label="Panel thông tin"
                className="hidden xl:flex w-80 shrink-0 flex-col bg-[#13161D] border-l border-[#262C38] overflow-y-auto p-4"
              >
                {inspectorContent}
              </aside>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Desktop Status Bar — Honest Runtime & Project State Only */}
      <footer className="h-8 shrink-0 px-4 flex items-center justify-between gap-4 bg-[#11141A] border-t border-[#262C38] text-[11px] text-[#A0A8B8]">
        <div className="flex items-center gap-3 min-w-0">
          <span className="truncate">
            Mục tiêu: Windows 10/11 x64 · Lưu trữ:{' '}
            {capabilities.tauriConnected ? 'Tauri Desktop' : 'IndexedDB cục bộ'}
          </span>
          <span className="hidden md:inline text-[#6C7587]">|</span>
          <span className="hidden md:inline text-[#F97316]">
            FFmpeg / WhisperX: Chưa tích hợp
          </span>
        </div>

        <div className="flex items-center gap-4 shrink-0 font-mono">
          {activeProject ? (
            <>
              <span className="hidden sm:inline">
                {activeProject.videoSource.resolution ?? activeProject.videoSource.format}
                {activeProject.videoSource.fps ? ` · ${activeProject.videoSource.fps}fps` : ''}
              </span>
              <span>TC {formatTimecode(playheadSec, activeProject.videoSource.fps ?? 30)}</span>
            </>
          ) : (
            <span className="hidden sm:inline font-sans text-[#6C7587]">Chưa mở dự án</span>
          )}
          <span className="hidden md:inline font-sans text-[#6C7587]">Datedit © Đạt Lê IT</span>
        </div>
      </footer>
    </div>
  );
}
