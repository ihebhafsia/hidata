import { describe, expect, it } from 'vitest';

import {
  clampPercentage,
  formatCount,
  formatPercentage,
  formatSample,
  qualityLabel,
  rangeLabel,
} from './profile-presentation';

describe('dataset profile presentation', () => {
  it('keeps quality percentages within display bounds', () => {
    expect(clampPercentage(-4)).toBe(0);
    expect(clampPercentage(101.2)).toBe(100);
    expect(formatPercentage(91.25)).toBe('91.3%');
  });

  it('formats potentially large database counts without losing integer precision', () => {
    expect(formatCount('9007199254740993')).toBe('9,007,199,254,740,993');
  });

  it('uses deterministic human-readable labels', () => {
    expect(qualityLabel(92)).toBe('Excellent');
    expect(qualityLabel(59.9)).toBe('Needs attention');
    expect(formatSample(null)).toBe('null');
    expect(rangeLabel(10, 20)).toBe('10–20');
  });
});
