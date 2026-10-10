'use client';

import { useDeferredValue, useMemo, useState } from 'react';

import type {
  DatasetColumnProfile,
  DatasetProfile,
  DatasetProfileIssue,
  DatasetQualityDimension,
  DatasetQualityReport,
} from '../../../../../../../../lib/contracts';
import {
  clampPercentage,
  formatCompactCount,
  formatCount,
  formatPercentage,
  formatSample,
  formatStatistic,
  formatType,
  qualityLabel,
  qualityTone,
  rangeLabel,
} from './profile-presentation';

interface DatasetProfileViewProps {
  profile: DatasetProfile;
}

const qualityDimensionNames = ['completeness', 'validity', 'uniqueness', 'consistency'] as const;

const toneClasses = {
  emerald: {
    surface: 'border-emerald-200 bg-emerald-50',
    text: 'text-emerald-700',
    bar: 'bg-emerald-500',
  },
  lime: {
    surface: 'border-lime-200 bg-lime-50',
    text: 'text-lime-700',
    bar: 'bg-lime-500',
  },
  amber: {
    surface: 'border-amber-200 bg-amber-50',
    text: 'text-amber-700',
    bar: 'bg-amber-500',
  },
  red: {
    surface: 'border-red-200 bg-red-50',
    text: 'text-red-700',
    bar: 'bg-red-500',
  },
} as const;

function ProfileMetric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_18px_45px_-38px_rgba(15,23,42,0.65)]">
      <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-slate-400">
        {label}
      </p>
      <p className="mt-3 text-3xl font-semibold tracking-[-0.05em] text-slate-950">{value}</p>
      <p className="mt-2 text-xs leading-5 text-slate-500">{detail}</p>
    </div>
  );
}

function QualityScore({ quality }: { quality: DatasetQualityReport }) {
  const score = clampPercentage(quality.score);
  const tone = qualityTone(score);
  const classes = toneClasses[tone];

  return (
    <section
      aria-labelledby="quality-score-title"
      className="overflow-hidden rounded-2xl border border-slate-200 bg-[#112d26] text-white shadow-[0_26px_70px_-45px_rgba(5,25,20,0.9)]"
    >
      <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[13rem_1fr] lg:items-center">
        <div className="mx-auto text-center lg:mx-0">
          <div
            aria-label={`Data quality score ${score.toFixed(1)} out of 100`}
            className="relative grid size-40 place-items-center rounded-full"
            role="img"
            style={{
              background: `conic-gradient(#52c59d ${score * 3.6}deg, rgba(255,255,255,0.12) 0deg)`,
            }}
          >
            <div className="grid size-[8.25rem] place-items-center rounded-full bg-[#112d26]">
              <div>
                <p className="text-4xl font-semibold tracking-[-0.06em]">{score.toFixed(1)}</p>
                <p className="mt-1 text-xs text-emerald-100/60">out of 100</p>
              </div>
            </div>
          </div>
          <p className="mt-4 text-sm font-semibold text-emerald-200">{qualityLabel(score)}</p>
        </div>

        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">
            Transparent scoring
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-[-0.04em]" id="quality-score-title">
            Data quality score
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-emerald-50/65">
            This score is a weighted result of four visible dimensions. Every deduction is tied to
            the issues and column evidence below.
          </p>
          <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-emerald-100/45">
              Formula used
            </p>
            <p className="mt-2 break-words font-mono text-xs leading-5 text-emerald-50/90">
              {quality.formula}
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {qualityDimensionNames.map((name) => (
              <span
                className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-xs text-emerald-50/75"
                key={name}
              >
                <span className="capitalize">{name}</span>{' '}
                <span className="font-semibold text-white">
                  {formatWeight(quality.weights[name])}
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className={`h-1 ${classes.bar}`} aria-hidden="true" />
    </section>
  );
}

function formatWeight(value: number): string {
  const percentage = value <= 1 ? value * 100 : value;
  return `${percentage.toFixed(0)}%`;
}

function DimensionCard({
  dimension,
  name,
  weight,
}: {
  dimension: DatasetQualityDimension;
  name: (typeof qualityDimensionNames)[number];
  weight: number;
}) {
  const score = clampPercentage(dimension.score);
  const tone = qualityTone(score);
  const classes = toneClasses[tone];

  return (
    <article className={`rounded-2xl border p-5 ${classes.surface}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold capitalize text-slate-700">{name}</p>
          <p className="mt-1 text-[0.68rem] text-slate-500">{formatWeight(weight)} of total</p>
        </div>
        <div className={`text-right ${classes.text}`}>
          <p className="text-2xl font-semibold tracking-[-0.04em]">{score.toFixed(1)}</p>
          <p className="text-[0.65rem] font-semibold uppercase tracking-wider">/ 100</p>
        </div>
      </div>
      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/80">
        <div className={`h-full rounded-full ${classes.bar}`} style={{ width: `${score}%` }} />
      </div>
      <p className="mt-4 text-xs leading-5 text-slate-600">{dimension.explanation}</p>
      <p className="mt-3 text-[0.68rem] font-semibold text-slate-500">
        {dimension.issueCount === 0
          ? 'No affected values found'
          : `${dimension.issueCount} affected ${dimension.issueCount === 1 ? 'item' : 'items'}`}
      </p>
    </article>
  );
}

function QualityDimensions({ quality }: { quality: DatasetQualityReport }) {
  return (
    <section aria-labelledby="quality-dimensions-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-[#27705e]">
            Score breakdown
          </p>
          <h2
            className="mt-1 text-2xl font-semibold tracking-[-0.04em]"
            id="quality-dimensions-title"
          >
            Quality dimensions
          </h2>
        </div>
        <p className="max-w-lg text-xs leading-5 text-slate-500">
          Each dimension is scored independently, then combined using the displayed weights.
        </p>
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {qualityDimensionNames.map((name) => (
          <DimensionCard
            dimension={quality.dimensions[name]}
            key={name}
            name={name}
            weight={quality.weights[name]}
          />
        ))}
      </div>
    </section>
  );
}

function severityStyle(severity: DatasetProfileIssue['severity']) {
  if (severity === 'ERROR') return 'border-red-200 bg-red-50 text-red-800';
  if (severity === 'WARNING') return 'border-amber-200 bg-amber-50 text-amber-900';
  return 'border-sky-200 bg-sky-50 text-sky-800';
}

function IssuesPanel({ issues }: { issues: DatasetProfileIssue[] }) {
  return (
    <section aria-labelledby="quality-issues-title">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-[#27705e]">
            Evidence
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-[-0.04em]" id="quality-issues-title">
            Quality issues
          </h2>
        </div>
        <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-600">
          {issues.length} found
        </span>
      </div>

      {issues.length === 0 ? (
        <div className="mt-5 flex gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-900">
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-100 font-bold"
          >
            ✓
          </span>
          <div>
            <h3 className="font-semibold">No material quality issues detected</h3>
            <p className="mt-1 text-sm leading-6 text-emerald-800/75">
              The profiler did not find threshold-breaking problems in the full dataset statistics.
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-5 grid gap-3 lg:grid-cols-2">
          {issues.map((issue, index) => (
            <article
              className={`rounded-2xl border p-5 ${severityStyle(issue.severity)}`}
              key={`${issue.code}-${issue.column ?? 'dataset'}-${index}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-white/70 px-2 py-1 text-[0.62rem] font-bold tracking-wider">
                  {issue.severity}
                </span>
                <span className="font-mono text-[0.65rem] opacity-60">{issue.code}</span>
              </div>
              <h3 className="mt-3 text-sm font-semibold">
                {issue.column ? `${issue.column}: ` : ''}
                {issue.message}
              </h3>
              {issue.count !== undefined && issue.count !== null ? (
                <p className="mt-3 text-xs opacity-75">
                  {formatCount(issue.count)} affected
                  {issue.percentage !== undefined && issue.percentage !== null
                    ? ` · ${formatPercentage(issue.percentage)}`
                    : ''}
                </p>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function ColumnTypeBadge({ inferredType }: Pick<DatasetColumnProfile, 'inferredType'>) {
  return (
    <span className="inline-flex rounded-md bg-slate-100 px-2 py-1 font-mono text-[0.68rem] font-semibold text-slate-600">
      {formatType(inferredType)}
    </span>
  );
}

function SchemaExplorer({ columns }: { columns: DatasetColumnProfile[] }) {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(columns[0]?.id ?? '');
  const deferredQuery = useDeferredValue(query);
  const filtered = useMemo(() => {
    const normalized = deferredQuery.trim().toLocaleLowerCase();
    if (!normalized) return columns;
    return columns.filter(
      (column) =>
        column.name.toLocaleLowerCase().includes(normalized) ||
        formatType(column.inferredType).toLocaleLowerCase().includes(normalized),
    );
  }, [columns, deferredQuery]);
  const selected =
    columns.find((column) => column.id === selectedId) ?? filtered[0] ?? columns[0] ?? null;

  return (
    <section aria-labelledby="schema-title">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-[#27705e]">
            Schema explorer
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-[-0.04em]" id="schema-title">
            Column profiler
          </h2>
        </div>
        <label className="block w-full sm:w-64">
          <span className="sr-only">Search columns</span>
          <input
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-[#27705e] focus:ring-2 focus:ring-emerald-100"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search columns or types"
            type="search"
            value={query}
          />
        </label>
      </div>

      {columns.length === 0 ? (
        <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          The profile completed without any columns to display.
        </div>
      ) : (
        <div className="mt-5 grid overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_22px_65px_-50px_rgba(15,23,42,0.75)] lg:grid-cols-[20rem_1fr]">
          <div className="border-b border-slate-200 lg:border-b-0 lg:border-r">
            <div className="grid grid-cols-[1fr_auto] border-b border-slate-100 bg-slate-50 px-4 py-3 text-[0.65rem] font-semibold uppercase tracking-wider text-slate-400">
              <span>{filtered.length} columns</span>
              <span>Missing</span>
            </div>
            <div className="max-h-[38rem] overflow-y-auto">
              {filtered.length === 0 ? (
                <p className="p-6 text-center text-sm text-slate-500">No matching columns.</p>
              ) : (
                filtered.map((column) => {
                  const active = selected?.id === column.id;
                  return (
                    <button
                      aria-pressed={active}
                      className={`grid w-full grid-cols-[1fr_auto] items-center gap-3 border-b border-slate-100 px-4 py-3.5 text-left transition last:border-b-0 ${
                        active
                          ? 'bg-emerald-50 shadow-[inset_3px_0_0_#27705e]'
                          : 'hover:bg-slate-50'
                      }`}
                      key={column.id}
                      onClick={() => setSelectedId(column.id)}
                      type="button"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-slate-800">
                          {column.name}
                        </span>
                        <span className="mt-1 block text-[0.68rem] text-slate-400">
                          {formatType(column.inferredType)} · {formatCount(column.uniqueCount)}{' '}
                          unique
                        </span>
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          column.nullPercentage > 0 ? 'text-amber-700' : 'text-slate-400'
                        }`}
                      >
                        {formatPercentage(column.nullPercentage)}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
          <div className="min-w-0 p-5 sm:p-7">
            {selected ? <ColumnDetails column={selected} /> : null}
          </div>
        </div>
      )}
    </section>
  );
}

function ColumnDetails({ column }: { column: DatasetColumnProfile }) {
  return (
    <article aria-labelledby={`column-${column.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-slate-400">
            Column {column.position + 1}
          </p>
          <h3
            className="mt-1 break-words text-2xl font-semibold tracking-[-0.04em]"
            id={`column-${column.id}`}
          >
            {column.name}
          </h3>
        </div>
        <ColumnTypeBadge inferredType={column.inferredType} />
      </div>

      <dl className="mt-6 grid gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:grid-cols-2 xl:grid-cols-4">
        <ColumnStat label="Missing" value={formatPercentage(column.nullPercentage)} />
        <ColumnStat label="Unique values" value={formatCompactCount(column.uniqueCount)} />
        <ColumnStat label="Cardinality" value={formatPercentage(column.cardinality * 100)} />
        <ColumnStat
          label="Type mismatches"
          value={formatPercentage(column.typeInconsistencyPercentage)}
        />
      </dl>

      <div className="mt-7 grid gap-7 xl:grid-cols-2">
        <DistributionPreview column={column} />
        <div>
          <h4 className="text-sm font-semibold text-slate-800">Descriptive statistics</h4>
          <dl className="mt-3 grid grid-cols-2 gap-3">
            <Statistic label="Minimum" value={formatStatistic(column.minValue)} />
            <Statistic label="Maximum" value={formatStatistic(column.maxValue)} />
            <Statistic label="Mean" value={formatStatistic(column.mean)} />
            <Statistic label="Median" value={formatStatistic(column.median)} />
            <Statistic label="Std. deviation" value={formatStatistic(column.standardDeviation)} />
            <Statistic label="Null values" value={formatCount(column.nullCount)} />
          </dl>
        </div>
      </div>

      <div className="mt-7 grid gap-7 xl:grid-cols-2">
        <TypeDistribution column={column} />
        <div>
          <h4 className="text-sm font-semibold text-slate-800">Sample values</h4>
          {column.sampleValues.length === 0 ? (
            <p className="mt-3 rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
              No non-null sample values are available.
            </p>
          ) : (
            <ul className="mt-3 flex flex-wrap gap-2" aria-label="Sample values">
              {column.sampleValues.map((sample, index) => (
                <li
                  className="max-w-full truncate rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-600"
                  key={`${formatSample(sample)}-${index}`}
                  title={formatSample(sample)}
                >
                  {formatSample(sample)}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </article>
  );
}

function ColumnStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-slate-50 p-3.5">
      <dt className="text-[0.65rem] font-semibold uppercase tracking-wider text-slate-400">
        {label}
      </dt>
      <dd className="mt-1 text-sm font-semibold text-slate-800">{value}</dd>
    </div>
  );
}

function Statistic({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-slate-50 p-3.5">
      <dt className="text-[0.65rem] font-semibold uppercase tracking-wider text-slate-400">
        {label}
      </dt>
      <dd className="mt-1 truncate text-sm font-semibold text-slate-700" title={value}>
        {value}
      </dd>
    </div>
  );
}

function TypeDistribution({ column }: { column: DatasetColumnProfile }) {
  const entries = Object.entries(column.typeDistribution).filter(
    (entry): entry is [string, number] => typeof entry[1] === 'number' && entry[1] > 0,
  );
  const total = entries.reduce((sum, [, count]) => sum + count, 0);

  return (
    <div>
      <h4 className="text-sm font-semibold text-slate-800">Observed value types</h4>
      {entries.length === 0 ? (
        <p className="mt-3 text-xs text-slate-500">No type distribution is available.</p>
      ) : (
        <div className="mt-3 space-y-3">
          {entries.map(([type, count]) => {
            const percentage = total > 0 ? (count / total) * 100 : 0;
            return (
              <div key={type}>
                <div className="flex justify-between gap-3 text-xs">
                  <span className="font-medium capitalize text-slate-600">
                    {type.toLocaleLowerCase()}
                  </span>
                  <span className="text-slate-400">{formatPercentage(percentage)}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[#3d967e]"
                    style={{ width: `${clampPercentage(percentage)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function DistributionPreview({ column }: { column: DatasetColumnProfile }) {
  const distribution = column.distribution;
  if (!distribution) {
    return (
      <div>
        <h4 className="text-sm font-semibold text-slate-800">Distribution preview</h4>
        <div className="mt-3 rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
          A distribution is not meaningful for this column.
        </div>
      </div>
    );
  }

  const points =
    distribution.kind === 'NUMERIC'
      ? distribution.buckets.map((bucket) => ({
          label: rangeLabel(bucket.lower, bucket.upper),
          count: bucket.count,
          percentage:
            distribution.denominator > 0 ? (bucket.count / distribution.denominator) * 100 : 0,
        }))
      : distribution.values.map((item) => ({
          label: formatSample(item.value),
          count: item.count,
          percentage: item.percentage,
        }));
  const visible = points.slice(0, 10);
  const largest = Math.max(1, ...visible.map((point) => point.count));

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-sm font-semibold text-slate-800">Distribution preview</h4>
        <span className="text-[0.65rem] font-semibold uppercase tracking-wider text-slate-400">
          {distribution.kind === 'NUMERIC' ? 'Histogram' : 'Top values'}
        </span>
      </div>
      <div
        aria-label={`Distribution of ${column.name}`}
        className="mt-3 flex h-44 items-end gap-1.5 rounded-xl border border-slate-100 bg-slate-50 px-3 pb-9 pt-4"
        role="img"
      >
        {visible.map((point, index) => (
          <div
            className="relative flex h-full min-w-0 flex-1 items-end"
            key={`${point.label}-${index}`}
          >
            <div
              className="w-full min-w-1 rounded-t bg-[#4ca88e] transition-[height]"
              style={{
                height: point.count === 0 ? '0%' : `${Math.max(4, (point.count / largest) * 100)}%`,
              }}
              title={`${point.label}: ${formatCount(point.count)} (${formatPercentage(point.percentage)})`}
            />
            <span
              className="absolute left-1/2 top-[calc(100%+0.45rem)] w-full -translate-x-1/2 truncate text-center text-[0.55rem] text-slate-400"
              title={point.label}
            >
              {point.label}
            </span>
          </div>
        ))}
      </div>
      {distribution.kind === 'CATEGORICAL' && distribution.truncated ? (
        <p className="mt-2 text-[0.68rem] text-slate-400">
          Showing the most frequent values; the full set is larger.
        </p>
      ) : null}
    </div>
  );
}

export function DatasetProfileView({ profile }: DatasetProfileViewProps) {
  if (!profile.quality) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
        The profile is marked ready, but its quality summary is unavailable. The immutable original
        remains safely stored.
      </div>
    );
  }

  return (
    <div className="space-y-12">
      <section aria-label="Profile overview">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-[#27705e]">
              Profile overview
            </p>
            <h2 className="mt-1 text-2xl font-semibold tracking-[-0.04em]">Dataset at a glance</h2>
          </div>
          {profile.completedAt ? (
            <p className="text-xs text-slate-400">
              Profiled {new Date(profile.completedAt).toLocaleString()}
            </p>
          ) : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <ProfileMetric
            detail="Records included in the profile"
            label="Rows"
            value={formatCompactCount(profile.rowCount)}
          />
          <ProfileMetric
            detail="Fields discovered in the active sheet"
            label="Columns"
            value={formatCompactCount(profile.columnCount)}
          />
          <ProfileMetric
            detail={`${formatPercentage(profile.duplicateRowPercentage)} of all rows`}
            label="Duplicate rows"
            value={formatCompactCount(profile.duplicateRowCount)}
          />
          <ProfileMetric
            detail={
              profile.profiledSheet
                ? `Profiled sheet: ${profile.profiledSheet}`
                : 'Profiled from the uploaded table'
            }
            label={profile.availableSheets.length === 0 ? 'Source format' : 'Sheets detected'}
            value={
              profile.availableSheets.length === 0
                ? 'CSV'
                : formatCompactCount(profile.availableSheets.length)
            }
          />
        </div>
      </section>

      <QualityScore quality={profile.quality} />
      <QualityDimensions quality={profile.quality} />
      <IssuesPanel issues={profile.issues} />
      <SchemaExplorer columns={profile.columns} />
    </div>
  );
}
