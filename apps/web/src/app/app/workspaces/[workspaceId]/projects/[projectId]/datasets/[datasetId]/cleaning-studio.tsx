'use client';

import { useMemo, useState } from 'react';

import { apiRequest, getErrorMessage } from '../../../../../../../../lib/api';
import type { DatasetSummary } from '../../../../../../../../lib/contracts';

type Operation = Record<string, unknown> & { type: string; column?: string };
interface Preview {
  columns: string[];
  before_rows: string[][];
  after_rows: string[][];
  row_count: number;
  operations: Array<{ affected_column: string | null; estimated_affected_rows: number }>;
}

const operationNames = [
  'REMOVE_DUPLICATES',
  'DROP_ROWS',
  'DROP_COLUMNS',
  'RENAME_COLUMN',
  'FILL_MISSING',
  'TRIM_WHITESPACE',
  'NORMALIZE_CASE',
  'CONVERT_TYPE',
  'NORMALIZE_DATE',
  'NORMALIZE_NUMERIC',
] as const;

export function CleaningStudio({
  dataset,
  onApplied,
}: {
  dataset: DatasetSummary;
  onApplied: (value: DatasetSummary) => void;
}) {
  const [sourceVersionId, setSourceVersionId] = useState(dataset.versions[0]?.id ?? '');
  const [type, setType] = useState<(typeof operationNames)[number]>('TRIM_WHITESPACE');
  const [column, setColumn] = useState(dataset.profile?.columns[0]?.name ?? '');
  const [parameter, setParameter] = useState('');
  const [operations, setOperations] = useState<Operation[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = `/workspaces/${dataset.workspaceId}/projects/${dataset.projectId}/datasets/${dataset.id}`;
  const source = dataset.versions.find((version) => version.id === sourceVersionId);
  const columns = dataset.profile?.columns.map((item) => item.name) ?? [];

  const proposed = useMemo<Operation>(() => {
    if (type === 'REMOVE_DUPLICATES') return { type };
    if (type === 'DROP_ROWS')
      return { type, row_indices: parameter.split(',').map(Number).filter(Number.isInteger) };
    if (type === 'DROP_COLUMNS') return { type, columns: [column] };
    if (type === 'RENAME_COLUMN') return { type, column, new_name: parameter };
    if (type === 'FILL_MISSING') {
      const strategy = ['MEAN', 'MEDIAN', 'MODE'].includes(parameter.toUpperCase())
        ? parameter.toUpperCase()
        : 'CUSTOM';
      return { type, column, strategy, ...(strategy === 'CUSTOM' ? { value: parameter } : {}) };
    }
    if (type === 'NORMALIZE_CASE') return { type, column, case: parameter || 'LOWER' };
    if (type === 'CONVERT_TYPE') return { type, column, target_type: parameter || 'STRING' };
    if (type === 'NORMALIZE_DATE')
      return { type, column, target_type: 'DATE', input_format: parameter || '%Y-%m-%d' };
    return { type, column };
  }, [column, parameter, type]);

  async function execute(apply: boolean) {
    if (!sourceVersionId || operations.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest<Preview | DatasetSummary>(
        `${base}/cleaning/${apply ? 'apply' : 'preview'}`,
        {
          method: 'POST',
          body: JSON.stringify({ sourceVersionId, operations }),
        },
      );
      if (apply) {
        onApplied(result as DatasetSummary);
        setOperations([]);
        setPreview(null);
      } else setPreview(result as Preview);
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function branch(sourceId: string) {
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest<DatasetSummary>(`${base}/versions/branch`, {
        method: 'POST',
        body: JSON.stringify({ sourceVersionId: sourceId }),
      });
      onApplied(result);
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="mt-12 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      aria-labelledby="cleaning-title"
    >
      <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#27705e]">
        Non-destructive workflow
      </p>
      <h2 className="mt-1 text-2xl font-semibold" id="cleaning-title">
        Cleaning Studio
      </h2>
      <p className="mt-2 text-sm text-slate-500">
        Preview a reproducible plan, then create a new immutable version. The source is never
        overwritten.
      </p>
      <div className="mt-5 grid gap-3 md:grid-cols-4">
        <label className="text-xs font-semibold text-slate-600">
          Branch from version
          <select
            className="mt-1 w-full rounded-lg border p-2 text-sm"
            value={sourceVersionId}
            onChange={(event) => setSourceVersionId(event.target.value)}
          >
            {dataset.versions.map((version) => (
              <option value={version.id} key={version.id}>
                v{version.versionNumber} · {version.kind}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Operation
          <select
            className="mt-1 w-full rounded-lg border p-2 text-sm"
            value={type}
            onChange={(event) => setType(event.target.value as typeof type)}
          >
            {operationNames.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Affected column
          <select
            className="mt-1 w-full rounded-lg border p-2 text-sm"
            value={column}
            onChange={(event) => setColumn(event.target.value)}
            disabled={type === 'REMOVE_DUPLICATES' || type === 'DROP_ROWS'}
          >
            {columns.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Parameter
          <input
            className="mt-1 w-full rounded-lg border p-2 text-sm"
            value={parameter}
            onChange={(event) => setParameter(event.target.value)}
            placeholder="mean, new name, type…"
          />
        </label>
      </div>
      <button
        className="mt-4 rounded-lg border px-4 py-2 text-sm font-semibold"
        onClick={() => {
          setOperations((items) => [...items, proposed]);
          setPreview(null);
        }}
        type="button"
      >
        Add operation
      </button>
      {operations.length > 0 ? (
        <ol className="mt-5 space-y-2">
          {operations.map((operation, index) => (
            <li className="flex justify-between rounded-lg bg-slate-50 p-3 text-sm" key={index}>
              <span>
                <strong>{operation.type}</strong>
                {operation.column ? ` · ${operation.column}` : ''}
                {preview?.operations[index]
                  ? ` · estimated ${preview.operations[index].estimated_affected_rows} rows`
                  : ''}
              </span>
              <button
                className="text-red-600"
                onClick={() => setOperations((items) => items.filter((_, item) => item !== index))}
                type="button"
              >
                Remove
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      {error ? (
        <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-5 flex gap-3">
        <button
          className="rounded-lg border px-4 py-2 text-sm font-semibold disabled:opacity-50"
          disabled={busy || operations.length === 0}
          onClick={() => void execute(false)}
          type="button"
        >
          Preview changes
        </button>
        <button
          className="rounded-lg bg-[#173f35] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          disabled={busy || !preview}
          onClick={() => void execute(true)}
          type="button"
        >
          Create cleaned version
        </button>
      </div>
      {preview ? (
        <div className="mt-7 grid gap-5 lg:grid-cols-2">
          <PreviewTable
            title="Before"
            columns={
              source?.metadata &&
              'columns' in source.metadata &&
              Array.isArray(source.metadata.columns)
                ? (source.metadata.columns as string[])
                : preview.columns
            }
            rows={preview.before_rows}
          />
          <PreviewTable title="After" columns={preview.columns} rows={preview.after_rows} />
        </div>
      ) : null}
      <div className="mt-8 border-t pt-6">
        <h3 className="font-semibold">Version and operation history</h3>
        <div className="mt-3 space-y-3">
          {dataset.versions.map((version) => (
            <article className="rounded-xl border p-4" key={version.id}>
              <div className="flex justify-between gap-3">
                <p className="font-semibold">
                  v{version.versionNumber} · {version.kind}
                </p>
                <button
                  className="text-xs font-semibold text-[#27705e] disabled:opacity-50"
                  disabled={busy}
                  onClick={() => void branch(version.id)}
                  type="button"
                >
                  Restore / branch
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {version.rowCount ?? 0} rows × {version.columnCount ?? 0} columns · parent{' '}
                {version.parentVersionId
                  ? `v${dataset.versions.find((item) => item.id === version.parentVersionId)?.versionNumber ?? '?'}`
                  : 'none'}
              </p>
              {version.cleaningOperations?.map((operation) => (
                <p className="mt-2 text-xs" key={operation.id}>
                  {operation.position + 1}. {operation.operation}
                  {operation.columnName ? ` on ${operation.columnName}` : ''} ·{' '}
                  {operation.affectedRows} affected
                </p>
              ))}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function PreviewTable({
  title,
  columns,
  rows,
}: {
  title: string;
  columns: string[];
  rows: string[][];
}) {
  return (
    <div className="min-w-0">
      <h3 className="text-sm font-semibold">{title} preview</h3>
      <div className="mt-2 overflow-auto rounded-lg border">
        <table className="min-w-full text-xs">
          <thead>
            <tr>
              {columns.map((name) => (
                <th className="bg-slate-50 p-2 text-left" key={name}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {row.map((value, cell) => (
                  <td className="border-t p-2" key={cell}>
                    {value || <span className="text-slate-300">null</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
