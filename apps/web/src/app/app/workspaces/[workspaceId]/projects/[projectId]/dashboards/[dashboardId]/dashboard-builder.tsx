'use client';

import { useCallback, useEffect, useState } from 'react';

import { apiRequest, getErrorMessage } from '../../../../../../../../lib/api';
import type { DatasetSummary } from '../../../../../../../../lib/contracts';

type WidgetType =
  | 'KPI'
  | 'TABLE'
  | 'LINE'
  | 'BAR'
  | 'AREA'
  | 'PIE'
  | 'DONUT'
  | 'SCATTER'
  | 'HISTOGRAM'
  | 'HEATMAP';
interface Configuration {
  dimensions: string[];
  metrics: Array<{ column?: string; aggregation: string; label?: string }>;
  filters: Array<Record<string, unknown>>;
  sorting: Array<{ column: string; direction: string }>;
  labels: { x?: string; y?: string; showLegend?: boolean };
  limit: number;
}
interface Widget {
  id: string;
  datasetId: string;
  datasetVersionId: string;
  type: WidgetType;
  title: string;
  configuration: Configuration;
  position: number;
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Dashboard {
  id: string;
  name: string;
  description: string | null;
  filters: Array<Record<string, unknown>>;
  widgets: Widget[];
}
interface Rendered {
  result: { columns: string[]; rows: unknown[][]; row_count: number };
  configuration: Configuration;
}

function WidgetView({ widget, rendered }: { widget: Widget; rendered: Rendered }) {
  const { columns, rows } = rendered.result;
  if (!rows.length)
    return (
      <div className="grid h-36 place-items-center text-sm text-slate-400">No matching data</div>
    );
  if (widget.type === 'KPI')
    return (
      <div className="py-8 text-center">
        <p className="text-4xl font-semibold text-emerald-800">{String(rows[0]?.[0] ?? '—')}</p>
        <p className="mt-2 text-xs text-slate-500">{columns[0]}</p>
      </div>
    );
  if (widget.type === 'TABLE')
    return (
      <div className="max-h-56 overflow-auto">
        <table className="w-full text-xs">
          <thead>
            <tr>
              {columns.map((column) => (
                <th className="bg-slate-50 p-2 text-left" key={column}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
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
    );
  const values = rows.map((row) => Number(row[row.length - 1])).filter(Number.isFinite);
  const max = Math.max(...values.map(Math.abs), 1);
  if (widget.type === 'HISTOGRAM') {
    const minimum = Math.min(...values);
    const maximum = Math.max(...values);
    const binCount = Math.min(10, Math.max(1, Math.ceil(Math.sqrt(values.length))));
    const width = (maximum - minimum) / binCount || 1;
    const bins = Array.from({ length: binCount }, (_, index) => ({
      lower: minimum + index * width,
      upper: index === binCount - 1 ? maximum : minimum + (index + 1) * width,
      count: 0,
    }));
    values.forEach((value) => {
      const index = Math.min(Math.floor((value - minimum) / width), binCount - 1);
      if (bins[index]) bins[index].count += 1;
    });
    const peak = Math.max(...bins.map((bin) => bin.count), 1);
    return (
      <div className="flex h-52 items-end gap-1 border-b px-2">
        {bins.map((bin, index) => (
          <div className="flex min-w-0 flex-1 flex-col items-center justify-end" key={index}>
            <span className="text-[10px]">{bin.count}</span>
            <div
              className="w-full rounded-t bg-emerald-700"
              style={{ height: `${Math.max(3, (bin.count / peak) * 150)}px` }}
              title={`${bin.lower.toFixed(2)}–${bin.upper.toFixed(2)}`}
            />
          </div>
        ))}
      </div>
    );
  }
  if (widget.type === 'SCATTER')
    return (
      <div className="relative h-52 border-b border-l">
        {rows.map((row, index) => {
          const x = Number(row[0]);
          const y = Number(row[1]);
          const xs = rows.map((item) => Number(item[0])).filter(Number.isFinite);
          const ys = rows.map((item) => Number(item[1])).filter(Number.isFinite);
          const xp = ((x - Math.min(...xs)) / (Math.max(...xs) - Math.min(...xs) || 1)) * 94;
          const yp = 94 - ((y - Math.min(...ys)) / (Math.max(...ys) - Math.min(...ys) || 1)) * 94;
          return (
            <span
              className="absolute h-3 w-3 rounded-full bg-emerald-600"
              title={`${x}, ${y}`}
              style={{ left: `${xp}%`, top: `${yp}%` }}
              key={index}
            />
          );
        })}
      </div>
    );
  if (widget.type === 'HEATMAP')
    return (
      <div className="grid grid-cols-4 gap-1">
        {rows.map((row, index) => {
          const value = Number(row[row.length - 1]);
          return (
            <div
              className="rounded p-3 text-center text-xs"
              style={{
                backgroundColor: `rgba(5, 150, 105, ${0.15 + (Math.abs(value) / max) * 0.75})`,
              }}
              title={row.map(String).join(' · ')}
              key={index}
            >
              {String(row[0])}
              <br />
              {String(value)}
            </div>
          );
        })}
      </div>
    );
  if (widget.type === 'PIE' || widget.type === 'DONUT') {
    const total = values.reduce((sum, value) => sum + Math.abs(value), 0) || 1;
    const palette = ['#047857', '#0d9488', '#2563eb', '#7c3aed', '#d97706', '#dc2626'];
    const gradient = rows
      .map((row, index) => {
        const start =
          (values.slice(0, index).reduce((sum, value) => sum + Math.abs(value), 0) / total) * 100;
        const end = start + (Math.abs(Number(row[row.length - 1])) / total) * 100;
        return `${palette[index % palette.length]} ${start}% ${end}%`;
      })
      .join(', ');
    return (
      <div className="flex flex-wrap items-center justify-center gap-6">
        <div
          className="relative h-40 w-40 rounded-full"
          style={{ background: `conic-gradient(${gradient})` }}
          role="img"
          aria-label={`${widget.type.toLowerCase()} chart`}
        >
          {widget.type === 'DONUT' ? (
            <div className="absolute inset-9 rounded-full bg-white" />
          ) : null}
        </div>
        <div className="space-y-2">
          {rows.map((row, index) => (
            <div className="flex items-center gap-2 text-xs" key={index}>
              <span
                className="h-3 w-3 rounded-sm"
                style={{ backgroundColor: palette[index % palette.length] }}
              />
              <span>{String(row[0])}</span>
              <strong>{String(row[row.length - 1])}</strong>
            </div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="flex h-52 items-end gap-2 border-b px-2">
      {rows.map((row, index) => {
        const value = Number(row[row.length - 1]);
        return (
          <div className="flex min-w-0 flex-1 flex-col items-center justify-end" key={index}>
            <span className="mb-1 text-[10px]">{String(value)}</span>
            <div
              className={`w-full rounded-t ${widget.type === 'AREA' ? 'bg-emerald-300' : widget.type === 'LINE' ? 'bg-teal-500' : 'bg-emerald-700'}`}
              style={{ height: `${Math.max(3, (Math.abs(value) / max) * 150)}px` }}
            />
            <span className="mt-1 max-w-full truncate text-[10px]">
              {String(row[0] ?? index + 1)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function DashboardBuilder({
  workspaceId,
  projectId,
  dashboardId,
}: {
  workspaceId: string;
  projectId: string;
  dashboardId: string;
}) {
  const base = `/workspaces/${workspaceId}/projects/${projectId}`;
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [renders, setRenders] = useState<Record<string, Rendered>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [datasetId, setDatasetId] = useState('');
  const [type, setType] = useState<WidgetType>('KPI');
  const [title, setTitle] = useState('New insight');
  const [dimension, setDimension] = useState('');
  const [metric, setMetric] = useState('');
  const [aggregation, setAggregation] = useState('COUNT');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filterColumn, setFilterColumn] = useState('');
  const [filterValue, setFilterValue] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [nextDashboard, nextDatasets] = await Promise.all([
        apiRequest<Dashboard>(`${base}/dashboards/${dashboardId}`),
        apiRequest<DatasetSummary[]>(`${base}/datasets`),
      ]);
      setDashboard(nextDashboard);
      setDatasets(nextDatasets);
      setDatasetId((current) => current || nextDatasets[0]?.id || '');
    } finally {
      setLoading(false);
    }
  }, [base, dashboardId]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (!dashboard) return;
    dashboard.widgets.forEach((widget) => {
      setErrors((state) => ({ ...state, [widget.id]: '' }));
      void apiRequest<Rendered>(`${base}/dashboards/${dashboardId}/widgets/${widget.id}/render`, {
        method: 'POST',
        body: JSON.stringify({ filters: [] }),
      })
        .then((value) => setRenders((state) => ({ ...state, [widget.id]: value })))
        .catch((error) =>
          setErrors((state) => ({ ...state, [widget.id]: getErrorMessage(error) })),
        );
    });
  }, [base, dashboard, dashboardId]);

  const activeDataset = datasets.find((item) => item.id === datasetId);
  const columns = activeDataset?.profile?.columns.map((item) => item.name) ?? [];
  async function addWidget() {
    if (!activeDataset?.versions[0]) return;
    setSaving(true);
    try {
      const grouped = ['LINE', 'BAR', 'AREA', 'PIE', 'DONUT', 'HEATMAP'].includes(type);
      const configuration = {
        dimensions: dimension ? [dimension] : [],
        metrics: [{ ...(metric ? { column: metric } : {}), aggregation, label: title }],
        filters: [],
        sorting: grouped && dimension ? [{ column: dimension, direction: 'ASC' }] : [],
        labels: { showLegend: true },
        limit: 100,
      };
      await apiRequest(
        editingId
          ? `${base}/dashboards/${dashboardId}/widgets/${editingId}`
          : `${base}/dashboards/${dashboardId}/widgets`,
        {
          method: editingId ? 'PATCH' : 'POST',
          body: JSON.stringify({
            ...(editingId ? {} : { datasetId, datasetVersionId: activeDataset.versions[0].id }),
            type,
            title,
            configuration,
          }),
        },
      );
      setEditingId(null);
      await load();
    } catch (error) {
      setErrors((state) => ({ ...state, form: getErrorMessage(error) }));
    } finally {
      setSaving(false);
    }
  }
  async function saveLayout() {
    if (!dashboard) return;
    setSaving(true);
    try {
      setDashboard(
        await apiRequest<Dashboard>(`${base}/dashboards/${dashboardId}/layout`, {
          method: 'PATCH',
          body: JSON.stringify({
            widgets: dashboard.widgets.map(({ id, position, x, y, width, height }) => ({
              id,
              position,
              x,
              y,
              width,
              height,
            })),
          }),
        }),
      );
    } finally {
      setSaving(false);
    }
  }
  async function removeWidget(id: string) {
    await apiRequest(`${base}/dashboards/${dashboardId}/widgets/${id}`, { method: 'DELETE' });
    await load();
  }
  async function editWidget(widget: Widget) {
    setEditingId(widget.id);
    setDatasetId(widget.datasetId);
    setType(widget.type);
    setTitle(widget.title);
    setDimension(widget.configuration.dimensions[0] ?? '');
    setMetric(widget.configuration.metrics[0]?.column ?? '');
    setAggregation(widget.configuration.metrics[0]?.aggregation ?? 'COUNT');
  }
  function adjust(id: string, change: Partial<Widget>) {
    setDashboard((current) =>
      current
        ? {
            ...current,
            widgets: current.widgets
              .map((widget) => (widget.id === id ? { ...widget, ...change } : widget))
              .sort((a, b) => a.position - b.position),
          }
        : current,
    );
  }
  async function saveFilter() {
    if (!dashboard) return;
    const filters =
      filterColumn && filterValue
        ? [{ column: filterColumn, operator: 'EQ', value: filterValue }]
        : [];
    setDashboard(
      await apiRequest<Dashboard>(`${base}/dashboards/${dashboardId}`, {
        method: 'PATCH',
        body: JSON.stringify({ filters }),
      }),
    );
  }

  if (loading)
    return (
      <main className="mx-auto max-w-7xl p-8">
        <div
          className="h-40 animate-pulse rounded-2xl bg-slate-100"
          aria-label="Loading dashboard"
        />
      </main>
    );
  if (!dashboard)
    return (
      <main className="p-8">
        <p className="rounded-lg bg-red-50 p-4">Dashboard could not be loaded.</p>
      </main>
    );
  return (
    <main className="mx-auto max-w-7xl p-4 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase text-emerald-700">Visualization studio</p>
          <h1 className="text-3xl font-semibold">{dashboard.name}</h1>
          <p className="text-sm text-slate-500">
            {dashboard.description || 'Interactive, version-backed analysis'}
          </p>
        </div>
        <button
          className="rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white"
          disabled={saving}
          onClick={() => void saveLayout()}
        >
          Save layout
        </button>
      </div>
      <section className="mt-6 rounded-2xl border bg-white p-4">
        <h2 className="font-semibold">Dashboard filter</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <select
            className="rounded-lg border p-2 text-sm"
            value={filterColumn}
            onChange={(event) => setFilterColumn(event.target.value)}
          >
            <option value="">No global filter</option>
            {[
              ...new Set(
                datasets.flatMap(
                  (item) => item.profile?.columns.map((column) => column.name) ?? [],
                ),
              ),
            ].map((column) => (
              <option key={column}>{column}</option>
            ))}
          </select>
          <input
            className="rounded-lg border p-2 text-sm"
            value={filterValue}
            onChange={(event) => setFilterValue(event.target.value)}
            placeholder="Exact value"
          />
          <button className="rounded-lg border px-3 text-sm" onClick={() => void saveFilter()}>
            Apply and save
          </button>
        </div>
      </section>
      <section className="mt-6 rounded-2xl border bg-white p-4">
        <h2 className="font-semibold">Add widget</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
          <select
            className="rounded-lg border p-2 text-sm"
            value={datasetId}
            onChange={(event) => setDatasetId(event.target.value)}
          >
            {datasets.map((item) => (
              <option value={item.id} key={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <select
            className="rounded-lg border p-2 text-sm"
            value={type}
            onChange={(event) => setType(event.target.value as WidgetType)}
          >
            {[
              'KPI',
              'TABLE',
              'LINE',
              'BAR',
              'AREA',
              'PIE',
              'DONUT',
              'SCATTER',
              'HISTOGRAM',
              'HEATMAP',
            ].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <select
            className="rounded-lg border p-2 text-sm"
            value={dimension}
            onChange={(event) => setDimension(event.target.value)}
          >
            <option value="">Dimension</option>
            {columns.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <select
            className="rounded-lg border p-2 text-sm"
            value={metric}
            onChange={(event) => setMetric(event.target.value)}
          >
            <option value="">Rows</option>
            {columns.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <select
            className="rounded-lg border p-2 text-sm"
            value={aggregation}
            onChange={(event) => setAggregation(event.target.value)}
          >
            {['COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'MEDIAN'].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <input
            className="rounded-lg border p-2 text-sm"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <button
          className="mt-3 rounded-lg bg-emerald-900 px-4 py-2 text-sm text-white"
          disabled={saving || !datasetId}
          onClick={() => void addWidget()}
        >
          {editingId ? 'Save widget' : 'Add widget'}
        </button>
        {editingId ? (
          <button
            className="ml-2 rounded-lg border px-4 py-2 text-sm"
            onClick={() => setEditingId(null)}
            type="button"
          >
            Cancel edit
          </button>
        ) : null}
        {errors.form ? <p className="mt-2 text-sm text-red-700">{errors.form}</p> : null}
      </section>
      {!dashboard.widgets.length ? (
        <div className="mt-6 grid min-h-52 place-items-center rounded-2xl border border-dashed text-slate-400">
          Add your first widget to begin.
        </div>
      ) : (
        <section className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-12">
          {dashboard.widgets.map((widget, index) => (
            <article
              className="rounded-2xl border bg-white p-4"
              style={{ gridColumn: `span ${Math.min(widget.width, 12)}` }}
              key={widget.id}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-semibold uppercase text-emerald-700">
                    {widget.type}
                  </p>
                  <h2 className="font-semibold">{widget.title}</h2>
                </div>
                <div className="flex gap-1">
                  <button
                    aria-label="Edit widget"
                    className="rounded border px-2 text-xs"
                    onClick={() => void editWidget(widget)}
                  >
                    Edit
                  </button>
                  <button
                    aria-label="Move earlier"
                    className="rounded border px-2"
                    disabled={index === 0}
                    onClick={() => {
                      const before = dashboard.widgets[index - 1];
                      if (before) {
                        adjust(widget.id, { position: index - 1 });
                        adjust(before.id, { position: index });
                      }
                    }}
                  >
                    ←
                  </button>
                  <button
                    aria-label="Move later"
                    className="rounded border px-2"
                    disabled={index === dashboard.widgets.length - 1}
                    onClick={() => {
                      const after = dashboard.widgets[index + 1];
                      if (after) {
                        adjust(widget.id, { position: index + 1 });
                        adjust(after.id, { position: index });
                      }
                    }}
                  >
                    →
                  </button>
                  <button
                    aria-label="Resize widget"
                    className="rounded border px-2"
                    onClick={() => adjust(widget.id, { width: widget.width === 12 ? 6 : 12 })}
                  >
                    ↔
                  </button>
                  <button
                    aria-label="Remove widget"
                    className="rounded border px-2 text-red-700"
                    onClick={() => void removeWidget(widget.id)}
                  >
                    ×
                  </button>
                </div>
              </div>
              <div className="mt-4">
                {errors[widget.id] ? (
                  <p className="rounded bg-red-50 p-3 text-sm text-red-700">{errors[widget.id]}</p>
                ) : renders[widget.id] ? (
                  <WidgetView widget={widget} rendered={renders[widget.id]!} />
                ) : (
                  <div
                    className="h-36 animate-pulse rounded bg-slate-100"
                    aria-label="Loading widget"
                  />
                )}
              </div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
