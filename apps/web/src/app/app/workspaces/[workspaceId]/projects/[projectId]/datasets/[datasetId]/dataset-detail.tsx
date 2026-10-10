'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { apiRequest, getErrorMessage } from '../../../../../../../../lib/api';
import type {
  DatasetProfile,
  DatasetStatus,
  DatasetSummary,
} from '../../../../../../../../lib/contracts';
import { DatasetProfileView } from './dataset-profile';
import { CleaningStudio } from './cleaning-studio';
import { DataExplorer } from './data-explorer';
import { StatisticsStudio } from './statistics-studio';
import { AiAnalyst } from './ai-analyst';
import { InsightsCenter } from './insights-center';
import { ReportCenter } from './report-center';

const ACTIVE_DATASET_STATUSES = new Set<DatasetStatus>(['UPLOADING', 'QUEUED', 'PROCESSING']);
const ACTIVE_PROFILE_STATUSES = new Set<DatasetProfile['status']>(['QUEUED', 'PROCESSING']);

interface DatasetDetailProps {
  workspaceId: string;
  projectId: string;
  datasetId: string;
}

function formatBytes(value: string): string {
  const bytes = Number(value);
  if (!Number.isFinite(bytes)) return `${value} bytes`;
  if (bytes < 1_024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1_024).toFixed(1)} KB`;
  return `${(bytes / 1_048_576).toFixed(2)} MB`;
}

function statusStyle(status: DatasetStatus | DatasetProfile['status']): string {
  if (status === 'READY') return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (status === 'FAILED') return 'border-red-200 bg-red-50 text-red-700';
  return 'border-amber-200 bg-amber-50 text-amber-800';
}

function StatusBadge({
  label,
  status,
}: {
  label: string;
  status: DatasetStatus | DatasetProfile['status'];
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.68rem] font-semibold ${statusStyle(status)}`}
    >
      <span
        aria-hidden="true"
        className={`size-1.5 rounded-full ${
          status === 'READY'
            ? 'bg-emerald-500'
            : status === 'FAILED'
              ? 'bg-red-500'
              : 'animate-pulse bg-amber-500'
        }`}
      />
      {label}: {status.toLocaleLowerCase()}
    </span>
  );
}

function DatasetDetailSkeleton() {
  return (
    <main className="min-h-screen bg-[#eef0eb] px-5 py-8 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-7xl animate-pulse" role="status" aria-label="Loading dataset">
        <div className="h-4 w-36 rounded bg-slate-200" />
        <div className="mt-8 h-9 w-72 rounded bg-slate-200" />
        <div className="mt-3 h-4 w-96 max-w-full rounded bg-slate-200" />
        <div className="mt-9 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((item) => (
            <div className="h-32 rounded-2xl border border-slate-200 bg-white" key={item} />
          ))}
        </div>
        <div className="mt-10 h-72 rounded-2xl border border-slate-200 bg-white" />
        <span className="sr-only">Loading dataset profile…</span>
      </div>
    </main>
  );
}

function ProcessingPanel({ profile }: { profile: DatasetProfile | null | undefined }) {
  const isProfiling = profile?.status === 'PROCESSING';
  return (
    <section
      aria-live="polite"
      className="overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-[0_22px_65px_-50px_rgba(15,23,42,0.75)]"
      role="status"
    >
      <div className="grid gap-7 p-6 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-center">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-amber-700">
            Profiling in progress
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-[-0.04em]">
            {isProfiling ? 'Calculating trustworthy statistics' : 'Preparing your dataset profile'}
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">
            HiData is inspecting every column, measuring quality dimensions, and generating
            distribution previews. This page updates automatically.
          </p>
        </div>
        <div className="flex items-center gap-3 rounded-xl bg-amber-50 px-4 py-3 text-amber-900">
          <span className="size-3 animate-pulse rounded-full bg-amber-500" aria-hidden="true" />
          <span className="text-sm font-semibold">Working securely</span>
        </div>
      </div>
      <ol className="grid border-t border-slate-100 text-xs sm:grid-cols-3">
        <ProcessingStep complete label="Original stored immutably" number="01" />
        <ProcessingStep complete label="Security validation passed" number="02" />
        <ProcessingStep current label="Profile and quality report" number="03" />
      </ol>
    </section>
  );
}

function ProcessingStep({
  complete,
  current,
  label,
  number,
}: {
  complete?: boolean;
  current?: boolean;
  label: string;
  number: string;
}) {
  return (
    <li className="flex items-center gap-3 border-b border-slate-100 px-5 py-4 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0">
      <span
        className={`grid size-7 place-items-center rounded-full font-mono text-[0.62rem] font-bold ${
          complete
            ? 'bg-emerald-100 text-emerald-700'
            : current
              ? 'bg-amber-100 text-amber-800'
              : 'bg-slate-100 text-slate-400'
        }`}
      >
        {complete ? '✓' : number}
      </span>
      <span className={current ? 'font-semibold text-slate-800' : 'text-slate-500'}>{label}</span>
    </li>
  );
}

function ProfileUnavailable({
  dataset,
  onRefresh,
  refreshing,
}: {
  dataset: DatasetSummary;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const failedProfile = dataset.profile?.status === 'FAILED';
  const message =
    dataset.profile?.errorMessage ?? dataset.errorMessage ?? 'A profiling report is not available.';
  const code = dataset.profile?.errorCode ?? dataset.errorCode;

  return (
    <section
      className={`rounded-2xl border p-6 sm:p-8 ${
        failedProfile || dataset.status === 'FAILED'
          ? 'border-red-200 bg-red-50'
          : 'border-amber-200 bg-amber-50'
      }`}
      role={failedProfile || dataset.status === 'FAILED' ? 'alert' : 'status'}
    >
      <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
        Profile unavailable
      </p>
      <h2 className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-slate-900">
        Your original file remains safely stored
      </h2>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">{message}</p>
      {code ? <p className="mt-3 font-mono text-xs text-slate-500">Reference: {code}</p> : null}
      <p className="mt-4 max-w-2xl text-xs leading-5 text-slate-500">
        Checking again refreshes the current state; it does not re-run profiling or modify the
        immutable uploaded original.
      </p>
      <button
        className="mt-5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        disabled={refreshing}
        onClick={onRefresh}
        type="button"
      >
        {refreshing ? 'Checking…' : 'Check again'}
      </button>
    </section>
  );
}

export function DatasetDetail({ workspaceId, projectId, datasetId }: DatasetDetailProps) {
  const [dataset, setDataset] = useState<DatasetSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const path = `/workspaces/${workspaceId}/projects/${projectId}/datasets/${datasetId}`;

  const load = useCallback(async () => {
    const result = await apiRequest<DatasetSummary>(path);
    setDataset(result);
    setError(null);
    return result;
  }, [path]);

  useEffect(() => {
    let active = true;
    void apiRequest<DatasetSummary>(path)
      .then((result) => {
        if (active) setDataset(result);
      })
      .catch((caughtError: unknown) => {
        if (active) setError(getErrorMessage(caughtError));
      });
    return () => {
      active = false;
    };
  }, [path]);

  const processing = dataset
    ? ACTIVE_DATASET_STATUSES.has(dataset.status) ||
      (dataset.profile ? ACTIVE_PROFILE_STATUSES.has(dataset.profile.status) : false)
    : false;
  useEffect(() => {
    if (!processing) return;
    const timer = window.setInterval(() => {
      void load().catch((caughtError: unknown) => setError(getErrorMessage(caughtError)));
    }, 2_000);
    return () => window.clearInterval(timer);
  }, [load, processing]);

  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await load();
    } catch (caughtError) {
      setError(getErrorMessage(caughtError));
    } finally {
      setIsRefreshing(false);
    }
  }, [load]);

  const backHref = `/app/workspaces/${workspaceId}/projects/${projectId}/datasets`;
  if (!dataset && !error) return <DatasetDetailSkeleton />;

  if (!dataset) {
    return (
      <main className="min-h-screen bg-[#eef0eb] px-5 py-12 sm:px-8">
        <div className="mx-auto max-w-3xl">
          <Link
            className="text-sm font-semibold text-[#27705e] hover:text-[#173f35]"
            href={backHref}
          >
            ← Back to datasets
          </Link>
          <div
            className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800"
            role="alert"
          >
            <h1 className="font-semibold">Dataset could not be loaded</h1>
            <p className="mt-2 text-sm">{error}</p>
            <button
              className="mt-4 rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-semibold"
              onClick={() => void refresh()}
              type="button"
            >
              Try again
            </button>
          </div>
        </div>
      </main>
    );
  }

  const original = dataset.versions[0];
  const profileReady = dataset.profile?.status === 'READY';

  return (
    <main className="min-h-screen bg-[#eef0eb] px-5 py-8 text-slate-950 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-7xl">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-2 text-sm text-slate-500"
        >
          <Link className="font-semibold text-[#27705e] hover:text-[#173f35]" href={backHref}>
            Datasets
          </Link>
          <span aria-hidden="true">/</span>
          <span className="truncate">{dataset.name}</span>
        </nav>

        <header className="mt-7 flex flex-wrap items-start justify-between gap-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label="Dataset" status={dataset.status} />
              {dataset.profile ? (
                <StatusBadge label="Profile" status={dataset.profile.status} />
              ) : null}
            </div>
            <h1 className="mt-4 break-words text-4xl font-semibold tracking-[-0.055em] sm:text-5xl">
              {dataset.name}
            </h1>
            <p className="mt-3 text-sm text-slate-500">
              {original?.originalFilename ?? 'Original file metadata is being prepared'}
              {original ? ` · ${formatBytes(original.sizeBytes)}` : ''}
            </p>
          </div>
          <button
            className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            disabled={isRefreshing}
            onClick={() => void refresh()}
            type="button"
          >
            {isRefreshing ? 'Refreshing…' : 'Refresh profile'}
          </button>
        </header>

        {error ? (
          <div
            className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            role="alert"
          >
            <span>Latest refresh failed: {error}</span>
            <button
              className="font-semibold underline"
              onClick={() => setError(null)}
              type="button"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        <div className="mt-10">
          {processing ? <ProcessingPanel profile={dataset.profile} /> : null}
          {!processing && profileReady && dataset.profile ? (
            <>
              <DatasetProfileView profile={dataset.profile} />
              <CleaningStudio dataset={dataset} onApplied={setDataset} />
              <DataExplorer dataset={dataset} />
              <StatisticsStudio dataset={dataset} />
              <InsightsCenter dataset={dataset} />
              <ReportCenter dataset={dataset} />
              <AiAnalyst dataset={dataset} />
            </>
          ) : null}
          {!processing && !profileReady ? (
            <ProfileUnavailable
              dataset={dataset}
              onRefresh={() => void refresh()}
              refreshing={isRefreshing}
            />
          ) : null}
        </div>

        {original ? (
          <details className="mt-12 rounded-2xl border border-slate-200 bg-white open:shadow-sm">
            <summary className="cursor-pointer px-5 py-4 text-sm font-semibold text-slate-700 sm:px-6">
              Original file provenance
            </summary>
            <dl className="grid gap-5 border-t border-slate-100 px-5 py-6 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
              <FileDetail label="Filename" value={original.originalFilename} />
              <FileDetail label="Media type" value={original.mimeType} />
              <FileDetail label="Size" value={formatBytes(original.sizeBytes)} />
              <FileDetail
                label="Ingestion shape"
                value={`${original.rowCount ?? '—'} rows × ${original.columnCount ?? '—'} columns`}
              />
              <div className="sm:col-span-2 lg:col-span-4">
                <dt className="text-[0.65rem] font-semibold uppercase tracking-wider text-slate-400">
                  SHA-256 integrity checksum
                </dt>
                <dd className="mt-1 break-all font-mono text-xs leading-5 text-slate-600">
                  {original.checksumSha256}
                </dd>
              </div>
            </dl>
          </details>
        ) : null}
      </div>
    </main>
  );
}

function FileDetail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[0.65rem] font-semibold uppercase tracking-wider text-slate-400">
        {label}
      </dt>
      <dd className="mt-1 break-words text-sm font-medium text-slate-700">{value}</dd>
    </div>
  );
}
