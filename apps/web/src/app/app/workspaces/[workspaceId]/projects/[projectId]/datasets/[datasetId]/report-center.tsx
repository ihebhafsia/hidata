'use client';

import { useCallback, useEffect, useState } from 'react';

import { apiRequest, getErrorMessage } from '../../../../../../../../lib/api';
import type { DatasetSummary } from '../../../../../../../../lib/contracts';

interface ReportArtifact {
  id: string;
  format: string;
  filename: string;
  sizeBytes: string;
}
interface ReportItem {
  id: string;
  title: string;
  context: string | null;
  status: string;
  datasetId: string;
  datasetVersionId: string;
  createdAt: string;
  executiveSummary: string | null;
  job: {
    id: string;
    status: string;
    progress: number;
    errorMessage: string | null;
    attempts: number;
  };
  artifacts: ReportArtifact[];
  datasetVersion: { versionNumber: number; checksumSha256: string };
}

export function ReportCenter({ dataset }: { dataset: DatasetSummary }) {
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [versionId, setVersionId] = useState(dataset.versions[0]?.id ?? '');
  const [title, setTitle] = useState(`${dataset.name} executive report`);
  const [context, setContext] = useState(
    'Executive review of performance, quality, trends, anomalies, and analytical evidence.',
  );
  const [formats, setFormats] = useState(['PDF', 'CSV', 'XLSX']);
  const [includeAi, setIncludeAi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = `/workspaces/${dataset.workspaceId}/projects/${dataset.projectId}/reports`;
  const load = useCallback(
    () =>
      apiRequest<ReportItem[]>(base)
        .then((items) => setReports(items.filter((item) => item.datasetId === dataset.id)))
        .catch((caught) => setError(getErrorMessage(caught))),
    [base, dataset.id],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (!reports.some((item) => ['QUEUED', 'RUNNING'].includes(item.job.status))) return;
    const timer = window.setInterval(() => void load(), 1500);
    return () => window.clearInterval(timer);
  }, [load, reports]);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const report = await apiRequest<ReportItem>(base, {
        method: 'POST',
        body: JSON.stringify({
          datasetId: dataset.id,
          datasetVersionId: versionId,
          title,
          context,
          formats,
          includeAiExplanations: includeAi,
        }),
      });
      setReports((current) => [report, ...current]);
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }
  async function action(report: ReportItem, operation: 'retry' | 'cancel') {
    try {
      await apiRequest(`${base}/${report.id}/${operation}`, { method: 'POST', body: '{}' });
      await load();
    } catch (caught) {
      setError(getErrorMessage(caught));
    }
  }
  function toggle(format: string) {
    setFormats((current) =>
      current.includes(format) ? current.filter((item) => item !== format) : [...current, format],
    );
  }

  return (
    <section
      className="mt-12 rounded-2xl border border-slate-200 bg-white p-6"
      aria-labelledby="reports-title"
    >
      <p className="font-mono text-xs font-semibold uppercase tracking-wider text-blue-700">
        Background reporting
      </p>
      <h2 className="mt-1 text-2xl font-semibold" id="reports-title">
        Executive reports
      </h2>
      <p className="mt-2 text-sm text-slate-500">
        Queue traceable reports without blocking your browser. Artifacts are stored privately and
        remain tied to an immutable dataset version.
      </p>
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        <label className="text-xs font-semibold">
          Title
          <input
            className="mt-1 w-full rounded-lg border p-2"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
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
      </div>
      <label className="mt-3 block text-xs font-semibold">
        Context
        <textarea
          className="mt-1 min-h-20 w-full rounded-lg border p-2"
          value={context}
          onChange={(event) => setContext(event.target.value)}
        />
      </label>
      <div className="mt-3 flex flex-wrap gap-4 text-sm">
        {['PDF', 'CSV', 'XLSX'].map((format) => (
          <label key={format}>
            <input
              checked={formats.includes(format)}
              onChange={() => toggle(format)}
              type="checkbox"
            />{' '}
            {format}
          </label>
        ))}
        <label>
          <input
            checked={includeAi}
            onChange={(event) => setIncludeAi(event.target.checked)}
            type="checkbox"
          />{' '}
          Include explicitly marked AI explanation
        </label>
      </div>
      <button
        className="mt-4 rounded-lg bg-blue-800 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
        disabled={busy || formats.length === 0 || title.trim().length < 2}
        onClick={() => void create()}
        type="button"
      >
        {busy ? 'Queueing…' : 'Generate report'}
      </button>
      {error ? (
        <p className="mt-4 rounded bg-red-50 p-3 text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-7 space-y-3">
        {reports.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-500">
            No report history for this dataset.
          </p>
        ) : (
          reports.map((report) => (
            <article className="rounded-xl border p-4" key={report.id}>
              <div className="flex flex-wrap justify-between gap-3">
                <div>
                  <h3 className="font-semibold">{report.title}</h3>
                  <p className="text-xs text-slate-500">
                    v{report.datasetVersion.versionNumber} ·{' '}
                    {new Date(report.createdAt).toLocaleString()} · attempt {report.job.attempts}
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">
                  {report.job.status}
                </span>
              </div>
              {['QUEUED', 'RUNNING'].includes(report.job.status) ? (
                <div className="mt-3">
                  <div className="h-2 overflow-hidden rounded bg-slate-100">
                    <div
                      className="h-full bg-blue-600 transition-all"
                      style={{ width: `${report.job.progress}%` }}
                    />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{report.job.progress}% complete</p>
                </div>
              ) : null}
              {report.executiveSummary ? (
                <p className="mt-3 text-sm text-slate-600">{report.executiveSummary}</p>
              ) : null}
              {report.job.errorMessage ? (
                <p className="mt-3 text-sm text-red-700">{report.job.errorMessage}</p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                {report.artifacts.map((artifact) => (
                  <a
                    className="rounded border px-3 py-1.5 text-xs font-semibold"
                    href={`${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api'}${base}/${report.id}/artifacts/${artifact.id}/download`}
                    key={artifact.id}
                  >
                    {artifact.format} · {Math.ceil(Number(artifact.sizeBytes) / 1024)} KB
                  </a>
                ))}
                {report.job.status === 'FAILED' || report.job.status === 'CANCELLED' ? (
                  <button
                    className="rounded border px-3 py-1.5 text-xs"
                    onClick={() => void action(report, 'retry')}
                    type="button"
                  >
                    Retry
                  </button>
                ) : null}
                {report.job.status === 'QUEUED' ? (
                  <button
                    className="rounded border px-3 py-1.5 text-xs"
                    onClick={() => void action(report, 'cancel')}
                    type="button"
                  >
                    Cancel
                  </button>
                ) : null}
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
