import { describe, expect, it } from 'vitest';
import { durationState, probeVideo, qualityLabel, qualityState } from './video';

describe('video checks', () => {
  it('uses the short side for quality, so portrait 1080×1920 is 1080p', () => {
    const portrait = { duration: 24, width: 1080, height: 1920 };
    expect(qualityLabel(portrait)).toBe('1080p');
    expect(qualityState(portrait)).toBe('ok');
    expect(qualityState({ duration: 24, width: 854, height: 480 })).toBe('warn');
  });

  it('accepts 15–60 seconds', () => {
    expect(durationState({ duration: 24, width: 1, height: 1 })).toBe('ok');
    expect(durationState({ duration: 10, width: 1, height: 1 })).toBe('warn');
    expect(durationState({ duration: 61, width: 1, height: 1 })).toBe('warn');
  });

  it('resolves null when the browser cannot read metadata (jsdom)', async () => {
    expect(await probeVideo(new File(['x'], 'a.mp4', { type: 'video/mp4' }))).toBeNull();
  });
});
