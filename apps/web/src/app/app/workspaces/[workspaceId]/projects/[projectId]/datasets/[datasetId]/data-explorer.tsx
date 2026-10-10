'use client';

import { useEffect, useState } from 'react';

import { apiRequest, getErrorMessage } from '../../../../../../../../lib/api';
import type { DatasetSummary } from '../../../../../../../../lib/contracts';

interface Result {
  columns: string[];
  rows: unknown[][];
  row_count: number;
  truncated: boolean;
  duration_ms: number;
}
interface History {
  id: string;
  mode: string;
  rowCount: number;
  durationMs: number;
  createdAt: string;
}

export function DataExplorer({ dataset }: { dataset: DatasetSummary }) {
  const columns = dataset.profile?.columns.map((item) => item.name) ?? [];
  const [versionId, setVersionId] = useState(dataset.versions[0]?.id ?? '');
  const [mode, setMode] = useState<'VISUAL' | 'SQL'>('VISUAL');
  const [selected, setSelected] = useState<string[]>(columns);
  const [filterColumn, setFilterColumn] = useState(columns[0] ?? '');
  const [operator, setOperator] = useState('EQ');
  const [value, setValue] = useState('');
  const [conditions, setConditions] = useState<Array<Record<string, unknown>>>([]);
  const [sortColumn, setSortColumn] = useState('');
  const [sortDirection, setSortDirection] = useState('ASC');
  const [groupBy, setGroupBy] = useState('');
  const [aggregate, setAggregate] = useState('');
  const [aggregateColumn, setAggregateColumn] = useState(columns[0] ?? '');
  const [limit, setLimit] = useState(100);
  const [sql, setSql] = useState('SELECT * FROM dataset LIMIT 100');
  const [result, setResult] = useState<Result | null>(null);
  const [history, setHistory] = useState<History[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const base = `/workspaces/${dataset.workspaceId}/projects/${dataset.projectId}/datasets/${dataset.id}`;

  useEffect(() => {
    void apiRequest<History[]>(`${base}/query/history`)
      .then(setHistory)
      .catch(() => undefined);
  }, [base]);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const body =
        mode === 'SQL'
          ? { datasetVersionId: versionId, sql, rowLimit: limit }
          : {
              datasetVersionId: versionId,
              visual: {
                select: selected,
                filters: conditions,
                sorts: sortColumn ? [{ column: sortColumn, direction: sortDirection }] : [],
                group_by: groupBy ? [groupBy] : [],
                aggregations: aggregate
                  ? [
                      {
                        function: aggregate,
                        ...(aggregate === 'COUNT' && !aggregateColumn
                          ? {}
                          : { column: aggregateColumn }),
                      },
                    ]
                  : [],
                limit,
              },
            };
      const response = await apiRequest<Result>(`${base}/query/${mode.toLowerCase()}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setResult(response);
      setHistory(await apiRequest<History[]>(`${base}/query/history`));
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function exportCsv() {
    if (!result) return;
    const escape = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`;
    const content = [result.columns, ...result.rows]
      .map((row) => row.map(escape).join(','))
      .join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([content], { type: 'text/csv' }));
    link.download = 'hidata-query-result.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <section
      className="mt-12 rounded-2xl border border-slate-200 bg-white p-6"
      aria-labelledby="explorer-title"
    >
      <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#27705e]">
        Constrained DuckDB
      </p>
      <h2 className="mt-1 text-2xl font-semibold" id="explorer-title">
        Data Explorer
      </h2>
      <p className="mt-2 text-sm text-slate-500">
        Explore an in-memory dataset with row limits, timeouts, and no filesystem, network,
        extension, or write access.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <select
          className="rounded-lg border p-2 text-sm"
          value={versionId}
          onChange={(event) => setVersionId(event.target.value)}
        >
          {dataset.versions.map((version) => (
            <option value={version.id} key={version.id}>
              v{version.versionNumber} · {version.kind}
            </option>
          ))}
        </select>
        <button
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${mode === 'VISUAL' ? 'bg-[#173f35] text-white' : 'border'}`}
          onClick={() => setMode('VISUAL')}
          type="button"
        >
          Visual builder
        </button>
        <button
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${mode === 'SQL' ? 'bg-[#173f35] text-white' : 'border'}`}
          onClick={() => setMode('SQL')}
          type="button"
        >
          Advanced SQL
        </button>
      </div>
      {mode === 'SQL' ? (
        <textarea
          className="mt-5 min-h-36 w-full rounded-lg border p-3 font-mono text-sm"
          value={sql}
          onChange={(event) => setSql(event.target.value)}
          aria-label="Read-only SQL"
        />
      ) : (
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <label className="text-xs font-semibold">
            Select columns
            <select
              multiple
              className="mt-1 h-28 w-full rounded-lg border p-2"
              value={selected}
              onChange={(event) =>
                setSelected([...event.target.selectedOptions].map((item) => item.value))
              }
            >
              {columns.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">
            Filter column
            <select
              className="mt-1 w-full rounded-lg border p-2"
              value={filterColumn}
              onChange={(event) => setFilterColumn(event.target.value)}
            >
              {columns.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">
            Condition
            <select
              className="mt-1 w-full rounded-lg border p-2"
              value={operator}
              onChange={(event) => setOperator(event.target.value)}
            >
              {[
                'EQ',
                'NE',
                'GT',
                'GTE',
                'LT',
                'LTE',
                'CONTAINS',
                'STARTS_WITH',
                'IS_NULL',
                'NOT_NULL',
                'BETWEEN',
              ].map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">
            Filter value
            <input
              className="mt-1 w-full rounded-lg border p-2"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={operator === 'BETWEEN' ? 'start,end' : ''}
            />
          </label>
          <label className="text-xs font-semibold">
            Sort
            <select
              className="mt-1 w-full rounded-lg border p-2"
              value={sortColumn}
              onChange={(event) => setSortColumn(event.target.value)}
            >
              <option value="">None</option>
              {columns.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">
            Direction
            <select
              className="mt-1 w-full rounded-lg border p-2"
              value={sortDirection}
              onChange={(event) => setSortDirection(event.target.value)}
            >
              <option>ASC</option>
              <option>DESC</option>
            </select>
          </label>
          <label className="text-xs font-semibold">
            Group by
            <select
              className="mt-1 w-full rounded-lg border p-2"
              value={groupBy}
              onChange={(event) => setGroupBy(event.target.value)}
            >
              <option value="">None</option>
              {columns.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">
            Aggregate
            <select
              className="mt-1 w-full rounded-lg border p-2"
              value={aggregate}
              onChange={(event) => setAggregate(event.target.value)}
            >
              <option value="">None</option>
              {['COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'MEDIAN'].map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">
            Aggregate column
            <select
              className="mt-1 w-full rounded-lg border p-2"
              value={aggregateColumn}
              onChange={(event) => setAggregateColumn(event.target.value)}
            >
              {columns.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <div className="md:col-span-3">
            <button
              className="rounded-lg border px-3 py-2 text-xs font-semibold"
              type="button"
              onClick={() => {
                const [first, second] = value.split(',', 2);
                setConditions((items) => [
                  ...items,
                  {
                    column: filterColumn,
                    operator,
                    value: first,
                    ...(operator === 'BETWEEN' ? { second_value: second ?? '' } : {}),
                  },
                ]);
                setValue('');
              }}
            >
              Add condition
            </button>
            <div className="mt-2 flex flex-wrap gap-2">
              {conditions.map((condition, index) => (
                <button
                  className="rounded-full bg-slate-100 px-3 py-1 text-xs"
                  onClick={() =>
                    setConditions((items) => items.filter((_, item) => item !== index))
                  }
                  type="button"
                  key={index}
                >
                  {String(condition.column)} {String(condition.operator)}{' '}
                  {String(condition.value ?? '')} ×
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      <div className="mt-4 flex items-end gap-3">
        <label className="text-xs font-semibold">
          Row limit
          <input
            type="number"
            min={1}
            max={1000}
            className="mt-1 block w-28 rounded-lg border p-2"
            value={limit}
            onChange={(event) => setLimit(Number(event.target.value))}
          />
        </label>
        <button
          className="rounded-lg bg-[#173f35] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
          disabled={busy}
          onClick={() => void run()}
          type="button"
        >
          {busy ? 'Running…' : 'Run query'}
        </button>
        {result ? (
          <button
            className="rounded-lg border px-4 py-2 text-sm font-semibold"
            onClick={exportCsv}
            type="button"
          >
            Export limited result
          </button>
        ) : null}
      </div>
      {error ? (
        <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      {result ? (
        <div className="mt-6">
          <p className="text-xs text-slate-500">
            {result.row_count} rows · {result.duration_ms} ms{result.truncated ? ' · limited' : ''}
          </p>
          <div className="mt-2 overflow-auto rounded-lg border">
            <table className="min-w-full text-xs">
              <thead>
                <tr>
                  {result.columns.map((name) => (
                    <th className="bg-slate-50 p-2 text-left" key={name}>
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row, index) => (
                  <tr key={index}>
                    {row.map((value, cell) => (
                      <td className="border-t p-2" key={cell}>
                        {String(value ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      <details className="mt-6 border-t pt-4">
        <summary className="cursor-pointer text-sm font-semibold">
          Query history ({history.length})
        </summary>
        {history.map((item) => (
          <p className="mt-2 text-xs text-slate-500" key={item.id}>
            {item.mode} · {item.rowCount} rows · {item.durationMs} ms ·{' '}
            {new Date(item.createdAt).toLocaleString()}
          </p>
        ))}
      </details>
    </section>
  );
}
