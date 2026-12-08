# Datedit

Datedit is a Windows-first video-editing desktop application built with React, TypeScript, Tauri 2 and FFmpeg.

## Requirements

- Windows 10/11 x64
- Node.js 22+
- Rust stable and the Visual Studio C++ Build Tools (MSVC)
- WebView2 Runtime
- FFmpeg and FFprobe available in `PATH`
- Python 3.11 for local WhisperX speech recognition

## Install and run

```powershell
npm ci
npm run dev
```

The Vite web version is useful for UI development. Native Windows file access, FFmpeg rendering, preview proxies and local WhisperX require the Tauri desktop runtime.

Run the Windows desktop application:

```powershell
npx tauri dev
```

Build a Windows installer:

```powershell
npm run build
npx tauri build
```

## Configure video tools

Install FFmpeg and FFprobe, then ensure both executables are available in the Windows `PATH`. In Datedit, open **Settings → FFmpeg, FFprobe & WhisperX** and run **Kiểm tra FFmpeg**.

## Install local AI

1. Install Python 3.11 x64 and enable **Add Python to PATH**.
2. Open Datedit Desktop and go to **Settings → FFmpeg, FFprobe & WhisperX**.
3. Click **Cài đặt WhisperX**. Datedit creates a dedicated environment under the application's Windows AppData folder and installs the pinned dependencies from `python/requirements-ai.txt`.
4. Import a video through the Windows file picker and open **AI Editing**.
5. Choose the WhisperX model and compute device, then run the analysis.

The local worker transcribes Vietnamese or English speech with word timestamps and uses FFmpeg's `silencedetect` filter to suggest silence cuts. The first analysis downloads the selected speech model. CUDA is attempted in automatic mode and falls back to CPU if unavailable. On GPUs with 4 GB VRAM, start with the `small` model.

## Current editing and export behavior

- The primary video and original-audio tracks can be split, trimmed and repositioned on the timeline.
- Preview playback maps timeline time to source time, including after cuts.
- AI-selected cuts can be applied to both the primary video and original-audio tracks.
- Export renders timeline positions and gaps, respects the original-audio track's mute/volume state, and can burn generated captions into the output.
- Export currently targets one imported source video per project. Multi-source compositing, independent external audio files, and full reference-style cloning are not yet implemented.
- WhisperX and FFmpeg features run in the Windows desktop app; the Vercel/web preview does not provide local file access or local AI execution.

## Validation

GitHub Actions validates the frontend with `npm ci`, TypeScript and Vite build, checks Python worker syntax, and compiles/tests the Windows Tauri backend.
