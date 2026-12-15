import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MIN_CLIP_DURATION,
  moveClip,
  splitClip,
  trimClip,
  validateClip,
  getTimelineDuration,
} from '../src/utils/timelineUtils';

const clip = {
  id: 'clip-1',
  trackId: 'track-v1',
  clipId: 'media-1',
  startSec: 2,
  durationSec: 8,
  sourceInSec: 1,
};

test('moveClip clamps negative timeline positions to zero', () => {
  assert.equal(moveClip(clip, -5).startSec, 0);
  assert.equal(moveClip(clip, 4.236).startSec, 4.24);
});

test('left trim preserves the clip end and advances source in-point', () => {
  const trimmed = trimClip(clip, 'left', 2.25, 20);
  assert.equal(trimmed.startSec, 4.25);
  assert.equal(trimmed.durationSec, 5.75);
  assert.equal(trimmed.sourceInSec, 3.25);
  assert.equal(trimmed.startSec + trimmed.durationSec, 10);
});

test('right trim cannot exceed source duration', () => {
  const trimmed = trimClip(clip, 'right', 100, 10);
  assert.equal(trimmed.durationSec, 9);
  assert.equal(validateClip(trimmed, 10), true);
});

test('trim keeps at least the minimum clip duration', () => {
  const trimmed = trimClip(clip, 'left', 100, 20);
  assert.equal(trimmed.durationSec, MIN_CLIP_DURATION);
});

test('splitClip creates source-contiguous segments', () => {
  const result = splitClip(clip, 5);
  assert.ok(result);
  const [left, right] = result;
  assert.equal(left.durationSec, 3);
  assert.equal(right.startSec, 5);
  assert.equal(right.durationSec, 5);
  assert.equal(right.sourceInSec, 4);
  assert.equal(left.sourceInSec + left.durationSec, right.sourceInSec);
});

test('splitClip rejects cuts too close to either edge', () => {
  assert.equal(splitClip(clip, 2.05), null);
  assert.equal(splitClip(clip, 9.95), null);
});

test('timeline duration uses the furthest clip end', () => {
  assert.equal(getTimelineDuration([clip, { ...clip, id: 'clip-2', startSec: 20, durationSec: 3 }]), 23);
  assert.equal(getTimelineDuration([]), 0);
});
