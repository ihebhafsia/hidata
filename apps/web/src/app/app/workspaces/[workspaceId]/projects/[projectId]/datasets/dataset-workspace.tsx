'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';

import { apiRequest, getErrorMessage, uploadFormData } from '../../../../../../../lib/api';
import type { DatasetSummary, ProjectSummary } from '../../../../../../../lib/contracts';

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const ACCEPTED_EXTENSIONS = new Set(['csv', 'xlsx']);
const ACTIVE_STATUSES = new Set(['UPLOADING', 'QUEUED', 'PROCESSING']);

interface DatasetWorkspaceProps {
  workspaceId: string;
  projectId: string;
}

function validateSelectedFile(file: File): string | null {
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (!extension || !ACCEPTED_EXTENSIONS.has(extension)) return 'Choose a CSV or XLSX file.';
  if (file.size === 0) return 'The selected file is empty.';
  if (file.size > MAX_FILE_BYTES) return 'The selected file exceeds the 25 MB limit.';
  return null;
}

function formatBytes(value: string): string {
  const bytes = Number(value);
  if (!Number.isFinite(bytes)) return `${value} bytes`;
  if (bytes < 1_024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1_024).toFixed(1)} KB`;
  return `${(bytes / 1_048_576).toFixed(1)} MB`;
}

function StatusBadge({ status }: Pick<DatasetSummary, 'status'>) {
  const style =
    status === 'READY'
      ? 'bg-emerald-50 text-emerald-700'
      : status === 'FAILED'
        ? 'bg-red-50 text-red-700'
        : 'bg-amber-50 text-amber-700';
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>{status}</span>
  );
}

export function DatasetWorkspace({ workspaceId, projectId }: DatasetWorkspaceProps) {
  const router = useRouter();
  const uploadAbort = useRef<AbortController | null>(null);
  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const basePath = `/workspaces/${workspaceId}/projects/${projectId}`;

  const loadDatasets = useCallback(async () => {
    const items = await apiRequest<DatasetSummary[]>(`${basePath}/datasets`);
    setDatasets(items);
    return items;
  }, [basePath]);

  useEffect(() => {
    let active = true;
    void Promise.all([apiRequest<ProjectSummary>(basePath), loadDatasets()])
      .then(([projectResult]) => {
        if (active) setProject(projectResult);
      })
      .catch((caughtError: unknown) => {
        if (!active) return;
        setError(getErrorMessage(caughtError));
        if (caughtError instanceof Error && 'status' in caughtError && caughtError.status === 401) {
          router.replace('/login?reason=session-expired');
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
      uploadAbort.current?.abort();
    };
  }, [basePath, loadDatasets, router]);

  const hasProcessingDataset = datasets.some((dataset) => ACTIVE_STATUSES.has(dataset.status));
  useEffect(() => {
    if (!hasProcessingDataset) return;
    const timer = window.setInterval(() => {
      void loadDatasets().catch((caughtError: unknown) => setError(getErrorMessage(caughtError)));
    }, 2_000);
    return () => window.clearInterval(timer);
  }, [hasProcessingDataset, loadDatasets]);

  function chooseFile(file: File | undefined) {
    if (!file) return;
    const issue = validateSelectedFile(file);
    setError(issue);
    setSelectedFile(issue ? null : file);
    setProgress(0);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    chooseFile(event.target.files?.[0]);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    chooseFile(event.dataTransfer.files[0]);
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFile || isUploading) return;
    const formElement = event.currentTarget;
    const fields = new FormData(formElement);
    fields.set('file', selectedFile, selectedFile.name);
    const controller = new AbortController();
    uploadAbort.current = controller;
    setIsUploading(true);
    setProgress(0);
    setError(null);
    try {
      const created = await uploadFormData<DatasetSummary>(`${basePath}/datasets`, fields, {
        signal: controller.signal,
        onProgress: setProgress,
      });
      setDatasets((current) => [created, ...current.filter((item) => item.id !== created.id)]);
      setSelectedFile(null);
      setProgress(100);
      formElement.reset();
    } catch (caughtError) {
      if (!(caughtError instanceof DOMException && caughtError.name === 'AbortError')) {
        setError(getErrorMessage(caughtError));
        await loadDatasets().catch(() => undefined);
      }
    } finally {
      uploadAbort.current = null;
      setIsUploading(false);
    }
  }

  if (isLoading) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#eef0eb]">
        <p className="text-sm text-slate-500" role="status">
          Loading datasets…
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#eef0eb] px-5 py-8 text-slate-950 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-6xl">
        <nav aria-label="Breadcrumb" className="text-sm text-slate-500">
          <Link className="hover:text-[#173f35]" href="/app">
            Projects
          </Link>{' '}
          <span aria-hidden="true">/</span> <span>{project?.name ?? 'Project'}</span>
        </nav>

        <div className="mt-6 flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#27705e]">
              Secure ingestion
            </p>
            <h1 className="mt-2 text-4xl font-semibold tracking-[-0.05em]">Datasets</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
              Upload immutable CSV or XLSX originals. HiData validates content before accepting it.
            </p>
          </div>
          <Link
            className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold hover:bg-slate-50"
            href="/app"
          >
            Back to projects
          </Link>
        </div>

        {error ? (
          <div
            className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            role="alert"
          >
            {error}
          </div>
        ) : null}

        <form
          className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          onSubmit={handleUpload}
        >
          <div
            className={`rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
              isDragging ? 'border-[#27705e] bg-emerald-50' : 'border-slate-300 bg-slate-50'
            }`}
            onDragEnter={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={handleDrop}
          >
            <span
              className="mx-auto grid size-12 place-items-center rounded-xl bg-white text-xl text-[#27705e] shadow-sm"
              aria-hidden="true"
            >
              ↑
            </span>
            <p className="mt-4 font-semibold">Drop a CSV or XLSX file here</p>
            <p className="mt-1 text-sm text-slate-500">Maximum file size: 25 MB</p>
            <label
              className="mt-5 inline-flex cursor-pointer rounded-lg bg-[#173f35] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#205548]"
              htmlFor="dataset-file"
            >
              Choose file
            </label>
            <input
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              disabled={isUploading}
              id="dataset-file"
              name="file"
              onChange={handleFileChange}
              type="file"
            />
          </div>

          {selectedFile ? (
            <div className="mt-5 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Selected file
                </p>
                <p className="mt-1 truncate text-sm font-medium">{selectedFile.name}</p>
                <p className="text-xs text-slate-500">{formatBytes(String(selectedFile.size))}</p>
              </div>
              <div>
                <label className="text-sm font-medium" htmlFor="dataset-name">
                  Dataset name <span className="font-normal text-slate-400">optional</span>
                </label>
                <input
                  className="mt-2 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                  id="dataset-name"
                  maxLength={160}
                  name="name"
                  placeholder={selectedFile.name.replace(/\.[^.]+$/, '')}
                />
              </div>
              <button
                className="rounded-lg bg-[#173f35] px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isUploading}
                type="submit"
              >
                {isUploading ? 'Uploading…' : 'Upload dataset'}
              </button>
            </div>
          ) : null}

          {isUploading ? (
            <div className="mt-5" role="status">
              <div className="flex justify-between text-xs text-slate-500">
                <span>Uploading and validating</span>
                <span>{progress}%</span>
              </div>
              <progress className="mt-2 h-2 w-full accent-[#27705e]" max={100} value={progress}>
                {progress}%
              </progress>
            </div>
          ) : null}
        </form>

        <section aria-label="Recent datasets" className="mt-10">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-xl font-semibold tracking-[-0.03em]">Recent datasets</h2>
            <span className="text-xs text-slate-400">{datasets.length} of 50 shown</span>
          </div>
          {datasets.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center text-sm text-slate-500">
              No datasets yet. Upload the first immutable original above.
            </div>
          ) : (
            <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {datasets.map((dataset) => {
                const original = dataset.versions[0];
                return (
                  <article
                    className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 p-5 last:border-b-0"
                    key={dataset.id}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-3">
                        <h3 className="truncate font-semibold">{dataset.name}</h3>
                        <StatusBadge status={dataset.status} />
                      </div>
                      <p className="mt-1 text-sm text-slate-500">
                        {original
                          ? `${original.originalFilename} · ${formatBytes(original.sizeBytes)}`
                          : 'Original file is being prepared'}
                      </p>
                      {dataset.status === 'FAILED' ? (
                        <p className="mt-2 text-sm text-red-700">
                          {dataset.errorMessage ?? 'Processing failed.'}
                        </p>
                      ) : null}
                    </div>
                    <Link
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50"
                      href={`/app/workspaces/${workspaceId}/projects/${projectId}/datasets/${dataset.id}`}
                    >
                      View details
                    </Link>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
