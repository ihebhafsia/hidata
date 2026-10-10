'use client';

import { useState } from 'react';

import { apiRequest, getErrorMessage } from '../../../../../../../../lib/api';
import type { DatasetSummary } from '../../../../../../../../lib/contracts';

interface ColumnStatistics {
  column: string;
  valid_count: number;
  missing_count: number;
  invalid_count: number;
  mean: number;
  median: number;
  mode: number[];
  variance: number | null;
  standard_deviation: number | null;
  minimum: number;
  maximum: number;
  quartiles: { q1: number; q2: number; q3: number };
  iqr: number;
  histogram: Array<{ lower: number; upper: number; count: number }>;
  outliers: Array<{ row: number; value: number; z_score: number | null }>;
}
interface StatisticsResult {
  datasetVersionId: string;
  datasetVersionChecksum: string;
  engineVersion: string;
  methodology: Record<string, string>;
  columns: ColumnStatistics[];
  relationships: Array<{
    column_x: string;
    column_y: string;
    count: number;
    covariance: number | null;
    correlation: number | null;
  }>;
}

const number = (value: number | null) =>
  value === null
    ? 'undefined'
    : new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(value);

export function StatisticsStudio({ dataset }: { dataset: DatasetSummary }) {
  const numeric =
    dataset.profile?.columns
      .filter((column) => column.inferredType === 'INTEGER' || column.inferredType === 'NUMBER')
      .map((column) => column.name) ?? [];
  const [versionId, setVersionId] = useState(dataset.versions[0]?.id ?? '');
  const [selected, setSelected] = useState<string[]>(numeric.slice(0, 2));
  const [result, setResult] = useState<StatisticsResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const base = `/workspaces/${dataset.workspaceId}/projects/${dataset.projectId}/datasets/${dataset.id}`;

  async function analyze() {
    setBusy(true);
    setError(null);
    try {
      setResult(
        await apiRequest<StatisticsResult>(`${base}/statistics`, {
          method: 'POST',
          body: JSON.stringify({ datasetVersionId: versionId, columns: selected }),
        }),
      );
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="mt-12 rounded-2xl border border-slate-200 bg-white p-6"
      aria-labelledby="statistics-title"
    >
      <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#27705e]">
        Deterministic analytics
      </p>
      <h2 className="mt-1 text-2xl font-semibold" id="statistics-title">
        Statistical analysis
      </h2>
      <p className="mt-2 text-sm text-slate-500">
        Select numerical columns for reproducible descriptive statistics, distributions, outliers,
        covariance, and Pearson correlation.
      </p>
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        <label className="text-xs font-semibold">
          Dataset version
          <select
            className="mt-1 w-full rounded-lg border p-2"
            value={versionId}
            onChange={(event) => setVersionId(event.target.value)}
          >
            {dataset.versions.map((version) => (
              <option value={version.id} key={version.id}>
                v{version.versionNumber} · {version.kind}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold">
          Numerical columns
          <select
            multiple
            className="mt-1 h-28 w-full rounded-lg border p-2"
            value={selected}
            onChange={(event) =>
              setSelected([...event.target.selectedOptions].map((item) => item.value))
            }
          >
            {numeric.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      </div>
      <button
        className="mt-4 rounded-lg bg-[#173f35] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
        disabled={busy || selected.length === 0}
        onClick={() => void analyze()}
        type="button"
      >
        {busy ? 'Calculating…' : 'Calculate statistics'}
      </button>
      {numeric.length === 0 ? (
        <p className="mt-3 text-sm text-amber-700">
          No numerical columns were inferred for this dataset version.
        </p>
      ) : null}
      {error ? (
        <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      {result ? (
        <div className="mt-7 space-y-6">
          <p className="rounded-lg bg-slate-50 p-3 font-mono text-xs">
            Version {result.datasetVersionId} · SHA-256 {result.datasetVersionChecksum} ·{' '}
            {result.engineVersion}
          </p>
          <div className="grid gap-4 xl:grid-cols-2">
            {result.columns.map((column) => {
              const peak = Math.max(...column.histogram.map((bucket) => bucket.count), 1);
              return (
                <article className="rounded-xl border p-4" key={column.column}>
                  <h3 className="text-lg font-semibold">{column.column}</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {column.valid_count} included · {column.missing_count} missing ·{' '}
                    {column.invalid_count} invalid excluded
                  </p>
                  <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <dt className="text-slate-500">Mean / median</dt>
                      <dd>
                        {number(column.mean)} / {number(column.median)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Mode</dt>
                      <dd>{column.mode.map(number).join(', ')}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Variance / SD</dt>
                      <dd>
                        {number(column.variance)} / {number(column.standard_deviation)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Range</dt>
                      <dd>
                        {number(column.minimum)} – {number(column.maximum)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Quartiles</dt>
                      <dd>
                        {number(column.quartiles.q1)} · {number(column.quartiles.q2)} ·{' '}
                        {number(column.quartiles.q3)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">IQR / outliers</dt>
                      <dd>
                        {number(column.iqr)} / {column.outliers.length}
                      </dd>
                    </div>
                  </dl>
                  <div
                    className="mt-4 flex h-28 items-end gap-1"
                    aria-label={`${column.column} histogram`}
                  >
                    {column.histogram.map((bucket, index) => (
                      <div
                        title={`${number(bucket.lower)}–${number(bucket.upper)}: ${bucket.count}`}
                        className="min-w-2 flex-1 rounded-t bg-emerald-600"
                        style={{ height: `${Math.max(4, (bucket.count / peak) * 100)}%` }}
                        key={index}
                      />
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
          {result.relationships.length ? (
            <div>
              <h3 className="font-semibold">Numerical relationships</h3>
              <div className="mt-2 grid gap-3 md:grid-cols-2">
                {result.relationships.map((item) => (
                  <div
                    className="rounded-lg border p-3 text-sm"
                    key={`${item.column_x}-${item.column_y}`}
                  >
                    <strong>
                      {item.column_x} ↔ {item.column_y}
                    </strong>
                    <p>
                      Correlation: {number(item.correlation)} · covariance:{' '}
                      {number(item.covariance)}
                    </p>
                    <p className="text-xs text-slate-500">Pairwise complete rows: {item.count}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          <details className="rounded-lg bg-slate-50 p-4">
            <summary className="cursor-pointer text-sm font-semibold">
              Methodology and reproducibility
            </summary>
            {Object.entries(result.methodology).map(([name, explanation]) => (
              <p className="mt-2 text-xs text-slate-600" key={name}>
                <strong>{name}:</strong> {explanation}
              </p>
            ))}
          </details>
        </div>
      ) : null}
    </section>
  );
}
