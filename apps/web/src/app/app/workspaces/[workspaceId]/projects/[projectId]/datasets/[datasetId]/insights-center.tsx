'use client';

import { useCallback, useEffect, useState } from 'react';

import { apiRequest, getErrorMessage } from '../../../../../../../../lib/api';
import type { DatasetSummary } from '../../../../../../../../lib/contracts';

interface Insight {
  id: string;
  kind: string;
  title: string;
  summary: string;
  rankScore: number;
  magnitude: number;
  confidence: number;
  relevance: number;
  evidence: unknown;
  method: string;
  forecast: {
    points?: Array<{ step: number; estimate: number; lower: number; upper: number }>;
    disclaimer?: string;
  } | null;
}
interface Analysis {
  id: string;
  datasetVersionId: string;
  status: string;
  methodology: string;
  rowCount: number;
  createdAt: string;
  datasetVersion: { versionNumber: number; checksumSha256: string };
  insights: Insight[];
  anomalies: Array<{
    id: string;
    kind: string;
    columnName: string;
    period: string | null;
    value: number;
    expected: number | null;
    score: number | null;
    method: string;
    evidence: unknown;
  }>;
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

export function InsightsCenter({ dataset }: { dataset: DatasetSummary }) {
  const [versionId, setVersionId] = useState(dataset.versions[0]?.id ?? '');
  const [analyses, setAnalyses] = useState<Analysis[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const base = `/workspaces/${dataset.workspaceId}/projects/${dataset.projectId}/datasets/${dataset.id}/insights`;
  const load = useCallback(
    () =>
      apiRequest<Analysis[]>(base)
        .then(setAnalyses)
        .catch((caught) => setError(getErrorMessage(caught)))
        .finally(() => setLoading(false)),
    [base],
  );
  useEffect(() => {
    void load();
  }, [load]);

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      const analysis = await apiRequest<Analysis>(`${base}/generate`, {
        method: 'POST',
        body: JSON.stringify({ datasetVersionId: versionId }),
      });
      setAnalyses((current) => [analysis, ...current]);
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  const current = analyses[0];
  return (
    <section
      className="mt-12 rounded-2xl border border-slate-200 bg-white p-6"
      aria-labelledby="insights-title"
    >
      <p className="font-mono text-xs font-semibold uppercase tracking-wider text-orange-700">
        Proactive intelligence
      </p>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold" id="insights-title">
            Insights Center
          </h2>
          <p className="mt-2 max-w-3xl text-sm text-slate-500">
            Deterministic trend, change, anomaly, concentration, correlation, and eligible forecast
            discovery with inspectable evidence.
          </p>
        </div>
        <div className="flex gap-2">
          <select
            className="rounded-lg border p-2 text-sm"
            value={versionId}
            onChange={(event) => setVersionId(event.target.value)}
          >
            {dataset.versions.map((version) => (
              <option value={version.id} key={version.id}>
                v{version.versionNumber}
              </option>
            ))}
          </select>
          <button
            className="rounded-lg bg-orange-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            disabled={busy || !versionId}
            onClick={() => void generate()}
            type="button"
          >
            {busy ? 'Discovering…' : 'Discover insights'}
          </button>
        </div>
      </div>
      {error ? (
        <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      {loading ? <div className="mt-6 h-32 animate-pulse rounded-xl bg-slate-100" /> : null}
      {!loading && !current ? (
        <p className="mt-6 rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">
          No analysis yet. Suitable numerical, date, and category columns are selected from the
          dataset profile.
        </p>
      ) : null}
      {current ? (
        <div className="mt-7 space-y-6">
          <p className="rounded-lg bg-slate-50 p-3 font-mono text-xs">
            Version {current.datasetVersion.versionNumber} · SHA-256{' '}
            {current.datasetVersion.checksumSha256} · {current.rowCount} rows
          </p>
          <div className="grid gap-4 lg:grid-cols-2">
            {current.insights.map((insight) => (
              <article className="rounded-xl border p-4" key={insight.id}>
                <div className="flex justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-orange-700">
                      {insight.kind}
                    </p>
                    <h3 className="mt-1 font-semibold">{insight.title}</h3>
                  </div>
                  <span className="h-fit rounded-full bg-orange-50 px-2 py-1 text-xs font-semibold text-orange-800">
                    Rank {insight.rankScore.toFixed(1)}
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-600">{insight.summary}</p>
                <p className="mt-3 text-xs text-slate-500">
                  Confidence {percent(insight.confidence)} · relevance {percent(insight.relevance)}{' '}
                  · magnitude {percent(insight.magnitude)}
                </p>
                {insight.forecast ? (
                  <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
                    {insight.forecast.disclaimer}{' '}
                    {insight.forecast.points
                      ?.map(
                        (point) =>
                          `Step ${point.step}: ${point.estimate.toFixed(2)} (${point.lower.toFixed(2)}–${point.upper.toFixed(2)})`,
                      )
                      .join(' · ')}
                  </p>
                ) : null}
                <details className="mt-3 text-xs">
                  <summary className="cursor-pointer font-semibold">Evidence and method</summary>
                  <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-3">
                    {JSON.stringify(insight.evidence, null, 2)}
                  </pre>
                  <p className="mt-2 text-slate-600">{insight.method}</p>
                </details>
              </article>
            ))}
          </div>
          {current.anomalies.length ? (
            <div>
              <h3 className="font-semibold">Anomalies</h3>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                {current.anomalies.map((anomaly) => (
                  <article
                    className="rounded-lg border border-red-100 bg-red-50/40 p-3 text-sm"
                    key={anomaly.id}
                  >
                    <strong>
                      {anomaly.kind}: {anomaly.columnName}
                    </strong>
                    <p>
                      {anomaly.period ?? 'row'} · observed {anomaly.value.toFixed(2)}
                      {anomaly.expected === null
                        ? ''
                        : ` · baseline ${anomaly.expected.toFixed(2)}`}
                    </p>
                    <details className="mt-2 text-xs">
                      <summary>Evidence</summary>
                      <pre className="whitespace-pre-wrap">
                        {JSON.stringify(anomaly.evidence, null, 2)}
                      </pre>
                      <p>{anomaly.method}</p>
                    </details>
                  </article>
                ))}
              </div>
            </div>
          ) : null}
          <details className="rounded-lg bg-slate-50 p-4 text-xs">
            <summary className="cursor-pointer font-semibold">Ranking and methodology</summary>
            <p className="mt-2">
              Rank = 100 × (45% bounded magnitude + 35% confidence + 20% business relevance). It
              prioritizes review; it is not AI certainty.
            </p>
            <p className="mt-2">{current.methodology}</p>
          </details>
        </div>
      ) : null}
    </section>
  );
}
