import { SuggestedCutSegment, TranscriptLine, TranscriptWord } from '../types/ai';

function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const write = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i += 1) {
    const value = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, value < 0 ? value * 32768 : value * 32767, true);
  }
  return new Uint8Array(buffer);
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunkSize, bytes.length)));
  }
  return btoa(binary);
}

function findSilences(channel: Float32Array, sampleRate: number): SuggestedCutSegment[] {
  const windowSamples = Math.max(1, Math.floor(sampleRate * 0.12));
  const quiet: Array<{ start: number; end: number }> = [];
  let start = -1;
  for (let offset = 0; offset < channel.length; offset += windowSamples) {
    const end = Math.min(channel.length, offset + windowSamples);
    let energy = 0;
    for (let i = offset; i < end; i += 4) energy += channel[i] * channel[i];
    const rms = Math.sqrt(energy / Math.max(1, Math.ceil((end - offset) / 4)));
    if (rms < 0.008) {
      if (start < 0) start = offset / sampleRate;
    } else if (start >= 0) {
      const finish = offset / sampleRate;
      if (finish - start >= 0.75) quiet.push({ start, end: finish });
      start = -1;
    }
  }
  const duration = channel.length / sampleRate;
  if (start >= 0 && duration - start >= 0.75) quiet.push({ start, end: duration });
  return quiet.map((item, index) => ({
    id: `silence-${index}-${Math.round(item.start * 1000)}`,
    reason: 'silence',
    label: 'Khoảng lặng',
    detail: `Âm lượng thấp liên tục ${(item.end - item.start).toFixed(1)} giây (phát hiện cục bộ bằng RMS).`,
    startSec: Number(item.start.toFixed(2)),
    endSec: Number(item.end.toFixed(2)),
    selectedForRemoval: false,
    isDemo: false,
  }));
}

export async function analyzeVideoInBrowser(
  videoUrl: string,
  language: string,
  onProgress?: (message: string) => void
): Promise<{ transcript: TranscriptLine[]; suggestedCuts: SuggestedCutSegment[]; warnings: string[] }> {
  const response = await fetch(videoUrl);
  if (!response.ok) throw new Error('Không đọc được video trong bộ nhớ trình duyệt.');
  const blob = await response.blob();
  const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) throw new Error('Trình duyệt không hỗ trợ Web Audio API để phân tích âm thanh.');
  const context = new AudioContextClass();
  try {
    const metadataVideo = document.createElement('video');
    metadataVideo.preload = 'metadata';
    const metadataReady = new Promise<void>((resolve, reject) => {
      metadataVideo.addEventListener('loadedmetadata', () => resolve(), { once: true });
      metadataVideo.addEventListener('error', () => reject(new Error('Không đọc được metadata video để phân tích AI.')), { once: true });
    });
    metadataVideo.src = videoUrl;
    await metadataReady;
    const mediaDuration = metadataVideo.duration;
    metadataVideo.removeAttribute('src');
    metadataVideo.load();
    if (Number.isFinite(mediaDuration) && mediaDuration > 1200) throw new Error('Phân tích AI trên web hiện giới hạn video tối đa 20 phút để tránh vượt bộ nhớ trình duyệt.');
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    const source = decoded.getChannelData(0);
    const targetRate = 16000;
    const ratio = decoded.sampleRate / targetRate;
    const mono = new Float32Array(Math.ceil(source.length / ratio));
    for (let i = 0; i < mono.length; i += 1) {
      const sourceIndex = Math.floor(i * ratio);
      let sum = 0;
      let count = 0;
      for (let channel = 0; channel < decoded.numberOfChannels; channel += 1) {
        const data = decoded.getChannelData(channel);
        sum += data[Math.min(sourceIndex, data.length - 1)] ?? 0;
        count += 1;
      }
      mono[i] = sum / Math.max(1, count);
    }

    const chunkSeconds = 25;
    const chunkSamples = targetRate * chunkSeconds;
    const transcript: TranscriptLine[] = [];
    const totalChunks = Math.ceil(mono.length / chunkSamples);
    for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
      const from = chunkIndex * chunkSamples;
      const samples = mono.slice(from, Math.min(mono.length, from + chunkSamples));
      if (!samples.length) continue;
      onProgress?.(`AI đang nhận dạng lời nói: ${chunkIndex + 1}/${totalChunks}`);
      const audio = toBase64(encodeWav(samples, targetRate));
      const apiResponse = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioBase64: audio, language }),
      });
      const payload = await apiResponse.json().catch(() => ({}));
      if (!apiResponse.ok) throw new Error(payload.error || `AI API lỗi HTTP ${apiResponse.status}.`);
      const offset = from / targetRate;
      const segments = Array.isArray(payload.segments) ? payload.segments : [];
      for (const segment of segments) {
        const startSec = Math.max(0, Number(segment.startSec) || 0) + offset;
        const endSec = Math.max(startSec, Number(segment.endSec) || startSec) + offset;
        if (!String(segment.text || '').trim() || endSec <= startSec) continue;
        const words: TranscriptWord[] = Array.isArray(segment.words)
          ? segment.words.map((word: any, index: number) => ({
              id: `w-${chunkIndex}-${transcript.length}-${index}`,
              word: String(word.word || ''),
              startSec: Math.max(startSec, Number(word.startSec) + offset || startSec),
              endSec: Math.max(startSec, Number(word.endSec) + offset || startSec),
              isFiller: /^(à|ừm|ừ|ờ|thì|kiểu|uh|um|like)$/i.test(String(word.word || '').replace(/[,.!?]/g, '')),
            }))
          : [];
        transcript.push({
          id: `line-${chunkIndex}-${transcript.length}`,
          speaker: 'Người nói 1',
          startSec,
          endSec,
          text: String(segment.text).trim(),
          words,
        });
      }
    }
    const silences = findSilences(mono, targetRate);
    const fillerCuts: SuggestedCutSegment[] = transcript.flatMap((line) => {
      const words = line.words.filter((word) => word.isFiller && word.endSec > word.startSec);
      return words.map((word, index) => ({
        id: `filler-${line.id}-${index}`,
        reason: 'filler' as const,
        label: `Từ đệm: ${word.word}`,
        detail: 'Từ đệm được nhận dạng trong transcript AI; hãy nghe lại trước khi xóa.',
        startSec: Math.max(0, word.startSec - 0.04),
        endSec: word.endSec + 0.04,
        selectedForRemoval: false,
        isDemo: false,
      }));
    });
    return {
      transcript,
      suggestedCuts: [...silences, ...fillerCuts].sort((a, b) => a.startSec - b.startSec),
      warnings: ['Transcript được tạo bởi Gemini AI; hãy kiểm tra lại timestamp và từ đệm trước khi áp dụng.', 'Phân tích âm thanh chạy trên trình duyệt; video dài sẽ được chia thành các đoạn 25 giây.'],
    };
  } finally {
    await context.close();
  }
}
