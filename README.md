# Datedit — Web AI Video Editor

Datedit is a browser-based video editor built with React, TypeScript and Vite. The web application imports video files locally, stores projects in IndexedDB, edits a timeline, analyzes audio with Gemini AI, detects silence in the browser, and renders a WebM export using Canvas + MediaRecorder.

## Run locally

```bash
npm ci
npm run dev
```

## Deploy to Vercel

1. Import the GitHub repository into Vercel and select the Vite framework preset.
2. Keep the build command as `npm run build` and output directory as `dist`.
3. In **Vercel → Project → Settings → Environment Variables**, add:
   - Name: `GEMINI_API_KEY`
   - Value: your Google AI Studio Gemini API key
   - Environments: Production, Preview and Development as required
4. Redeploy after saving the environment variable.

The Gemini key is read only by server-side functions under `/api/ai`; it is not embedded in the browser bundle. Never add the key to a `VITE_*` variable or commit it to Git. For local API testing, use `npx vercel dev` with `GEMINI_API_KEY` in an ignored `.env.local`; plain `npm run dev` starts Vite only and does not run the serverless API.

## Web editing workflow

1. Create a project and import a supported browser-playable video (MP4/H.264 is recommended).
2. The source file is stored locally in IndexedDB in the current browser profile.
3. Edit the timeline, split and trim clips, adjust audio track controls, and edit captions.
4. Open **AI Editing** to extract audio in the browser and send short WAV chunks to the server-side Gemini transcription endpoint. The browser also scans audio energy to suggest silence cuts.
5. Open **Styles** and select a reference video to extract up to six frames. Gemini Vision compares those frames against the built-in presets and recommends a matching preset.
6. Open **Export** to render the visible timeline to WebM using Canvas, MediaRecorder and Web Audio. The finished file is downloaded by the browser.

## Current web runtime limits

- Web export currently produces **WebM**, not MP4/MOV/MKV. The browser controls which codecs are available.
- Export runs in real time and the tab must remain open until rendering finishes.
- The current renderer uses the project's imported source video. Multi-source compositing, independent external audio media and advanced transitions are not yet implemented.
- AI transcription sends audio chunks to Gemini through the Vercel function. Gemini API usage, quotas and billing are controlled by the Google AI account configured in `GEMINI_API_KEY`.
- Silence detection is local RMS analysis; filler-word suggestions depend on Gemini word timestamps and must be reviewed before applying.
- Clone Style analyzes sampled still frames. It cannot measure actual cut timing or audio dynamics from still images; the API explicitly reports that limitation.
- Projects and source media are stored in the browser's IndexedDB. They are not automatically synchronized between devices or browsers. Export a backup before clearing browser data.

## Validation

GitHub Actions runs TypeScript validation, the Vite production build, Python worker syntax checks and Rust backend checks. Passing CI verifies compilation, not end-to-end behavior on every browser, codec or video file.
