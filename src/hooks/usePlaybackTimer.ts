import { useEffect, useRef } from 'react';

interface UsePlaybackTimerOptions {
  isPlaying: boolean;
  durationSec: number;
  onTick: (updater: (prev: number) => number) => void;
  onStop: () => void;
}

export function usePlaybackTimer({
  isPlaying,
  durationSec,
  onTick,
  onStop,
}: UsePlaybackTimerOptions) {
  const lastFrameRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isPlaying) {
      lastFrameRef.current = null;
      return;
    }

    let rafId = 0;

    const step = (now: number) => {
      if (lastFrameRef.current !== null) {
        const deltaSec = (now - lastFrameRef.current) / 1000;
        onTick((prev) => {
          const next = prev + deltaSec;
          if (next >= durationSec) {
            onStop();
            return 0;
          }
          return next;
        });
      }
      lastFrameRef.current = now;
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, durationSec, onTick, onStop]);
}
