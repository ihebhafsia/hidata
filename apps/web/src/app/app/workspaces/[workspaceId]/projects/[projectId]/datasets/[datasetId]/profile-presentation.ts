import type { DatasetColumnType } from '../../../../../../../../lib/contracts';

const integerFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const compactFormatter = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});
const decimalFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 2,
});

export function clampPercentage(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export function formatCount(value: number | string): string {
  if (typeof value === 'number') return integerFormatter.format(value);
  if (/^-?\d+$/.test(value)) {
    try {
      return integerFormatter.format(BigInt(value));
    } catch {
      return value;
    }
  }
  return value;
}

export function formatCompactCount(value: number | string): string {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return formatCount(value);
  return compactFormatter.format(numeric);
}

export function formatPercentage(value: number, maximumFractionDigits = 1): string {
  return `${clampPercentage(value).toFixed(maximumFractionDigits)}%`;
}

export function formatStatistic(value: string | number | null): string {
  if (value === null) return 'Not applicable';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? decimalFormatter.format(value) : 'Not available';
  }
  return value || 'Empty string';
}

export function formatSample(value: string | number | boolean | null): string {
  if (value === null) return 'null';
  if (value === '') return '(empty)';
  return String(value);
}

export function formatType(type: DatasetColumnType): string {
  const labels: Record<DatasetColumnType, string> = {
    EMPTY: 'Empty',
    BOOLEAN: 'Boolean',
    INTEGER: 'Integer',
    NUMBER: 'Number',
    DATE: 'Date',
    DATETIME: 'Date & time',
    STRING: 'Text',
  };
  return labels[type];
}

export function qualityLabel(score: number): string {
  if (score >= 90) return 'Excellent';
  if (score >= 75) return 'Strong';
  if (score >= 60) return 'Fair';
  return 'Needs attention';
}

export function qualityTone(score: number): 'emerald' | 'lime' | 'amber' | 'red' {
  if (score >= 90) return 'emerald';
  if (score >= 75) return 'lime';
  if (score >= 60) return 'amber';
  return 'red';
}

export function rangeLabel(lower: number, upper: number): string {
  return `${decimalFormatter.format(lower)}–${decimalFormatter.format(upper)}`;
}
