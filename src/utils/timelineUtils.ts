
export type TimelineClip = {
  id: string;
  trackId: string;
  clipId: string;
  startSec: number;
  durationSec: number;
  sourceInSec: number;
};

export type TrimEdge = 'left' | 'right';

export const MIN_CLIP_DURATION = 0.1;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function roundTime(value: number): number {
  return Number(Math.max(0, value).toFixed(2));
}

export function getClipEnd(clip: TimelineClip): number {
  return clip.startSec + clip.durationSec;
}

export function moveClip(
  clip: TimelineClip,
  nextStartSec: number
): TimelineClip {
  return {
    ...clip,
    startSec: roundTime(nextStartSec),
  };
}

export function trimClip(
  clip: TimelineClip,
  edge: TrimEdge,
  deltaSec: number,
  sourceDurationSec: number
): TimelineClip {
  const delta = Number(deltaSec.toFixed(2));

  if (edge === 'left') {
    const minDelta = Math.max(
      -clip.sourceInSec,
      -clip.startSec
    );

    const maxDelta = clip.durationSec - MIN_CLIP_DURATION;
    const safeDelta = clamp(delta, minDelta, maxDelta);

    return {
      ...clip,
      startSec: roundTime(clip.startSec + safeDelta),
      durationSec: roundTime(clip.durationSec - safeDelta),
      sourceInSec: roundTime(clip.sourceInSec + safeDelta),
    };
  }

  const minDelta = MIN_CLIP_DURATION - clip.durationSec;
  const maxDelta =
    sourceDurationSec - clip.sourceInSec - clip.durationSec;

  const safeDelta = clamp(delta, minDelta, maxDelta);

  return {
    ...clip,
    durationSec: roundTime(clip.durationSec + safeDelta),
  };
}

export function splitClip(
  clip: TimelineClip,
  splitAtSec: number
): [TimelineClip, TimelineClip] | null {
  const relativeTime = splitAtSec - clip.startSec;

  if (
    relativeTime <= MIN_CLIP_DURATION ||
    relativeTime >= clip.durationSec - MIN_CLIP_DURATION
  ) {
    return null;
  }

  const left: TimelineClip = {
    ...clip,
    durationSec: roundTime(relativeTime),
  };

  const right: TimelineClip = {
    ...clip,
    id: `${clip.id}-split-${Date.now()}`,
    startSec: roundTime(splitAtSec),
    durationSec: roundTime(clip.durationSec - relativeTime),
    sourceInSec: roundTime(clip.sourceInSec + relativeTime),
  };

  return [left, right];
}

export function snapTime(
  value: number,
  snapPoints: number[],
  thresholdSec = 0.12
): number {
  let nearest = value;
  let smallestDistance = thresholdSec;

  for (const point of snapPoints) {
    const distance = Math.abs(point - value);

    if (distance < smallestDistance) {
      nearest = point;
      smallestDistance = distance;
    }
  }

  return roundTime(nearest);
}

export function sortTimelineClips<T extends TimelineClip>(
  clips: T[]
): T[] {
  return [...clips].sort(
    (a, b) =>
      a.trackId.localeCompare(b.trackId) ||
      a.startSec - b.startSec
  );
}

export function getTimelineDuration(
  clips: TimelineClip[]
): number {
  if (clips.length === 0) return 0;

  return Math.max(...clips.map(getClipEnd));
}

export function validateClip(
  clip: TimelineClip,
  sourceDurationSec: number
): boolean {
  return (
    clip.startSec >= 0 &&
    clip.sourceInSec >= 0 &&
    clip.durationSec >= MIN_CLIP_DURATION &&
    clip.sourceInSec + clip.durationSec <= sourceDurationSec + 0.001
  );
}
