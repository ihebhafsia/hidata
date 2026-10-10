'use client';

import { useEffect, useMemo, useState } from 'react';

import { apiRequest, getErrorMessage } from '../../../../../../../../lib/api';
import type { DatasetSummary } from '../../../../../../../../lib/contracts';

interface DashboardSummary {
  id: string;
  name: string;
}

interface AiAnswer {
  conversationId: string;
  messageId: string;
  clarificationRequired: boolean;
  clarification: string | null;
  answer: string | null;
  supportingNumbers: unknown;
  dataset: { id: string; versionId: string; checksum: string };
  method: { intent: string; tool: string | null; query: unknown; methodology?: unknown };
  visualization: { type: string; title: string; dimensions: string[]; metrics: unknown[] } | null;
}

interface Exchange {
  question: string;
  answer: AiAnswer;
}

export function AiAnalyst({ dataset }: { dataset: DatasetSummary }) {
  const [versionId, setVersionId] = useState(dataset.versions[0]?.id ?? '');
  const [question, setQuestion] = useState('');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [dashboards, setDashboards] = useState<DashboardSummary[]>([]);
  const [dashboardId, setDashboardId] = useState('');
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = useMemo(
    () =>
      `/workspaces/${dataset.workspaceId}/projects/${dataset.projectId}/datasets/${dataset.id}/ai`,
    [dataset.id, dataset.projectId, dataset.workspaceId],
  );

  useEffect(() => {
    void apiRequest<DashboardSummary[]>(
      `/workspaces/${dataset.workspaceId}/projects/${dataset.projectId}/dashboards`,
    )
      .then((items) => {
        setDashboards(items);
        setDashboardId(items[0]?.id ?? '');
      })
      .catch(() => undefined);
  }, [dataset.projectId, dataset.workspaceId]);

  function changeVersion(next: string) {
    setVersionId(next);
    setConversationId(null);
    setExchanges([]);
  }

  async function ask() {
    const submitted = question.trim();
    if (!submitted) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const answer = await apiRequest<AiAnswer>(`${base}/ask`, {
        method: 'POST',
        body: JSON.stringify({
          datasetVersionId: versionId,
          question: submitted,
          ...(conversationId ? { conversationId } : {}),
        }),
      });
      setConversationId(answer.conversationId);
      setExchanges((current) => [...current, { question: submitted, answer }]);
      setQuestion('');
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function addChart(messageId: string) {
    if (!dashboardId) return;
    setAdding(messageId);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`${base}/messages/${messageId}/add-to-dashboard`, {
        method: 'POST',
        body: JSON.stringify({ dashboardId }),
      });
      setNotice('Chart added to the selected dashboard.');
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setAdding(null);
    }
  }

  return (
    <section
      className="mt-12 rounded-2xl border border-slate-200 bg-white p-6"
      aria-labelledby="ai-title"
    >
      <p className="font-mono text-xs font-semibold uppercase tracking-wider text-violet-700">
        Grounded analysis
      </p>
      <h2 className="mt-1 text-2xl font-semibold" id="ai-title">
        AI data analyst
      </h2>
      <p className="mt-2 text-sm text-slate-500">
        Ask a question in plain language. HiData plans a constrained operation, executes it
        deterministically, and only then explains the result.
      </p>

      <label className="mt-5 block text-xs font-semibold">
        Dataset version
        <select
          className="mt-1 w-full rounded-lg border p-2 md:w-80"
          value={versionId}
          onChange={(event) => changeVersion(event.target.value)}
        >
          {dataset.versions.map((version) => (
            <option value={version.id} key={version.id}>
              v{version.versionNumber} · {version.kind}
            </option>
          ))}
        </select>
      </label>

      <div className="mt-5 space-y-4" aria-live="polite">
        {exchanges.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-sm text-slate-500">
            Try “Compare revenue by region” or “Show the mean and median of revenue.”
          </p>
        ) : null}
        {exchanges.map(({ question: asked, answer }) => (
          <article className="space-y-3 rounded-xl border p-4" key={answer.messageId}>
            <p className="text-sm font-semibold">You: {asked}</p>
            {answer.clarificationRequired ? (
              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                {answer.clarification}
              </p>
            ) : (
              <>
                <p className="text-sm leading-6">{answer.answer}</p>
                <p className="font-mono text-xs text-slate-500">
                  Version {answer.dataset.versionId} · SHA-256 {answer.dataset.checksum}
                </p>
                <div className="flex flex-wrap gap-2">
                  <details className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                    <summary className="cursor-pointer font-semibold">Show calculation</summary>
                    <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap">
                      {JSON.stringify(answer.supportingNumbers, null, 2)}
                    </pre>
                  </details>
                  <details className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                    <summary className="cursor-pointer font-semibold">Show query</summary>
                    <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap">
                      {JSON.stringify(answer.method, null, 2)}
                    </pre>
                  </details>
                  {answer.visualization ? (
                    <details className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                      <summary className="cursor-pointer font-semibold">Create chart</summary>
                      <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap">
                        {JSON.stringify(answer.visualization, null, 2)}
                      </pre>
                    </details>
                  ) : null}
                </div>
                {answer.visualization ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      className="rounded-lg border p-2 text-sm"
                      value={dashboardId}
                      onChange={(event) => setDashboardId(event.target.value)}
                      aria-label="Dashboard"
                    >
                      {dashboards.length ? (
                        dashboards.map((dashboard) => (
                          <option value={dashboard.id} key={dashboard.id}>
                            {dashboard.name}
                          </option>
                        ))
                      ) : (
                        <option value="">Create a dashboard first</option>
                      )}
                    </select>
                    <button
                      className="rounded-lg border border-violet-700 px-3 py-2 text-sm font-semibold text-violet-800 disabled:opacity-50"
                      disabled={!dashboardId || adding === answer.messageId}
                      onClick={() => void addChart(answer.messageId)}
                      type="button"
                    >
                      {adding === answer.messageId ? 'Adding…' : 'Add chart to dashboard'}
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </article>
        ))}
      </div>

      <div className="mt-5 flex gap-2">
        <textarea
          className="min-h-24 min-w-0 flex-1 rounded-lg border p-3 text-sm"
          maxLength={4000}
          placeholder="Ask about this dataset…"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
        />
        <button
          className="self-end rounded-lg bg-violet-800 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
          disabled={busy || !question.trim() || !versionId}
          onClick={() => void ask()}
          type="button"
        >
          {busy ? 'Analyzing…' : 'Ask'}
        </button>
      </div>
      {notice ? (
        <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>
      ) : null}
      {error ? (
        <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
