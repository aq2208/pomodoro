import { describe, expect, it } from 'vitest';
import { formatDuration } from './formatDuration';

describe('formatDuration', () => {
  it('formats whole minutes with zero seconds', () => {
    expect(formatDuration(25 * 60_000)).toBe('25:00');
  });

  it('pads single-digit minutes and seconds with a leading zero', () => {
    expect(formatDuration(5 * 60_000 + 9_000)).toBe('05:09');
  });

  it('rounds partial seconds to the nearest whole second', () => {
    expect(formatDuration(61_400)).toBe('01:01');
    expect(formatDuration(61_600)).toBe('01:02');
  });

  it('formats zero as 00:00', () => {
    expect(formatDuration(0)).toBe('00:00');
  });

  it('clamps negative remaining time to 00:00 rather than showing a negative duration', () => {
    expect(formatDuration(-5_000)).toBe('00:00');
  });

  it('formats durations over an hour without rolling into an hours component', () => {
    expect(formatDuration(90 * 60_000)).toBe('90:00');
  });
});
