'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { apiRequest, getErrorMessage } from '../../../../../../../lib/api';

interface DashboardSummary {
  id: string;
  name: string;
  description: string | null;
  updatedAt: string;
  _count: { widgets: number };
}

export function DashboardList({
  workspaceId,
  projectId,
}: {
  workspaceId: string;
  projectId: string;
}) {
  const router = useRouter();
  const base = `/workspaces/${workspaceId}/projects/${projectId}/dashboards`;
  const [dashboards, setDashboards] = useState<DashboardSummary[]>([]);
  const [name, setName] = useState('Analysis dashboard');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(
    () =>
      apiRequest<DashboardSummary[]>(base)
        .then(setDashboards)
        .catch((caught) => setError(getErrorMessage(caught)))
        .finally(() => setLoading(false)),
    [base],
  );
  useEffect(() => {
    void load();
  }, [load]);
  async function create() {
    try {
      const dashboard = await apiRequest<DashboardSummary>(base, {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
      router.push(
        `/app/workspaces/${workspaceId}/projects/${projectId}/dashboards/${dashboard.id}`,
      );
    } catch (caught) {
      setError(getErrorMessage(caught));
    }
  }
  return (
    <main className="mx-auto max-w-6xl p-6 md:p-10">
      <p className="font-mono text-xs uppercase text-emerald-700">Persistent insights</p>
      <h1 className="mt-1 text-3xl font-semibold">Dashboards</h1>
      <div className="mt-6 flex gap-2">
        <input
          className="min-w-0 flex-1 rounded-lg border p-3"
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-label="Dashboard name"
        />
        <button
          className="rounded-lg bg-emerald-900 px-5 text-sm font-semibold text-white"
          onClick={() => void create()}
        >
          Create dashboard
        </button>
      </div>
      {error ? <p className="mt-4 rounded bg-red-50 p-3 text-red-700">{error}</p> : null}
      {loading ? (
        <div className="mt-6 h-32 animate-pulse rounded-xl bg-slate-100" />
      ) : dashboards.length ? (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {dashboards.map((dashboard) => (
            <Link
              className="rounded-xl border bg-white p-5 transition hover:border-emerald-600"
              href={`/app/workspaces/${workspaceId}/projects/${projectId}/dashboards/${dashboard.id}`}
              key={dashboard.id}
            >
              <h2 className="font-semibold">{dashboard.name}</h2>
              <p className="mt-1 text-sm text-slate-500">
                {dashboard._count.widgets} widgets · updated{' '}
                {new Date(dashboard.updatedAt).toLocaleString()}
              </p>
            </Link>
          ))}
        </div>
      ) : (
        <p className="mt-8 rounded-xl border border-dashed p-10 text-center text-slate-400">
          No dashboards yet.
        </p>
      )}
    </main>
  );
}
