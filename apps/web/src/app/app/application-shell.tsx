'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';

import { apiRequest, getErrorMessage } from '../../lib/api';
import type { ProjectSummary, UserSummary, WorkspaceSummary } from '../../lib/contracts';

const navigation = [
  'Overview',
  'Projects',
  'Datasets',
  'Analytics',
  'Dashboards',
  'Reports',
] as const;

function EmptyProjects({ canCreate, onCreate }: { canCreate: boolean; onCreate: () => void }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
      <span className="mx-auto grid size-12 place-items-center rounded-xl bg-emerald-50 text-xl text-[#27705e]">
        +
      </span>
      <h2 className="mt-5 text-xl font-semibold tracking-[-0.03em]">Create your first project</h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
        Projects keep related analytics work and immutable dataset originals isolated inside this
        workspace.
      </p>
      {canCreate ? (
        <button
          className="mt-6 rounded-lg bg-[#173f35] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#205548]"
          onClick={onCreate}
          type="button"
        >
          New project
        </button>
      ) : (
        <p className="mt-5 text-xs font-medium text-slate-400">
          Your viewer role can read projects but cannot create them.
        </p>
      )}
    </div>
  );
}

export function ApplicationShell() {
  const router = useRouter();
  const [user, setUser] = useState<UserSummary | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState('');
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isProjectsLoading, setIsProjectsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [showWorkspaceForm, setShowWorkspaceForm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showInvitationForm, setShowInvitationForm] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([
      apiRequest<UserSummary>('/auth/me'),
      apiRequest<WorkspaceSummary[]>('/workspaces'),
    ])
      .then(([currentUser, availableWorkspaces]) => {
        if (!active) return;
        setUser(currentUser);
        setWorkspaces(availableWorkspaces);
        setActiveWorkspaceId(availableWorkspaces[0]?.id ?? '');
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
    };
  }, [router]);

  useEffect(() => {
    if (!activeWorkspaceId) {
      setProjects([]);
      return;
    }
    let active = true;
    setIsProjectsLoading(true);
    setError(null);
    void apiRequest<ProjectSummary[]>(`/workspaces/${activeWorkspaceId}/projects`)
      .then((items) => {
        if (active) setProjects(items);
      })
      .catch((caughtError: unknown) => {
        if (active) setError(getErrorMessage(caughtError));
      })
      .finally(() => {
        if (active) setIsProjectsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeWorkspaceId]);

  async function handleLogout() {
    await apiRequest('/auth/logout', { method: 'POST', retryAuth: false, body: '{}' }).catch(
      () => undefined,
    );
    router.replace('/login');
    router.refresh();
  }

  async function handleCreateProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeWorkspaceId) return;
    setIsSubmitting(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    try {
      const project = await apiRequest<ProjectSummary>(
        `/workspaces/${activeWorkspaceId}/projects`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: String(form.get('name') ?? '').trim(),
            description: String(form.get('description') ?? '').trim() || undefined,
          }),
        },
      );
      setProjects((current) => [project, ...current]);
      setShowProjectForm(false);
    } catch (caughtError) {
      setError(getErrorMessage(caughtError));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCreateWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    try {
      const workspace = await apiRequest<WorkspaceSummary>('/workspaces', {
        method: 'POST',
        body: JSON.stringify({ name: String(form.get('name') ?? '').trim() }),
      });
      setWorkspaces((current) => [workspace, ...current]);
      setActiveWorkspaceId(workspace.id);
      setShowWorkspaceForm(false);
    } catch (caughtError) {
      setError(getErrorMessage(caughtError));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleAcceptInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    try {
      const workspace = await apiRequest<WorkspaceSummary>('/invitations/accept', {
        method: 'POST',
        body: JSON.stringify({ token: String(form.get('token') ?? '').trim() }),
      });
      setWorkspaces((current) => [
        workspace,
        ...current.filter((item) => item.id !== workspace.id),
      ]);
      setActiveWorkspaceId(workspace.id);
      setShowInvitationForm(false);
    } catch (caughtError) {
      setError(getErrorMessage(caughtError));
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isLoading) return <ApplicationLoadingState />;

  const activeWorkspace = workspaces.find((workspace) => workspace.id === activeWorkspaceId);
  const canCreateProject = activeWorkspace?.role !== 'VIEWER';

  return (
    <div className="legacy-portfolio-shell min-h-screen bg-[#eef0eb] text-slate-950 lg:grid lg:grid-cols-[17rem_1fr]">
      <aside className="border-b border-slate-950/10 bg-[#132f28] px-5 py-5 text-white lg:min-h-screen lg:border-b-0 lg:border-r lg:border-white/10">
        <div className="flex items-center justify-between lg:block">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-lg bg-white text-sm font-black text-[#173f35]">
              H
            </span>
            <span className="font-semibold tracking-[-0.03em]">HiData</span>
          </div>
          <button
            className="text-xs text-emerald-100/70 hover:text-white lg:hidden"
            onClick={() => void handleLogout()}
            type="button"
          >
            Sign out
          </button>
        </div>

        <nav aria-label="Primary navigation" className="mt-8 hidden space-y-1 lg:block">
          {navigation.map((item) => (
            <a
              aria-current={item === 'Projects' ? 'page' : undefined}
              className={`block rounded-lg px-3 py-2.5 text-sm ${
                item === 'Projects'
                  ? 'bg-white/12 font-medium text-white'
                  : 'text-emerald-50/60 hover:bg-white/5 hover:text-white'
              }`}
              href={item === 'Projects' ? '/app' : '#'}
              key={item}
            >
              {item}
            </a>
          ))}
        </nav>

        <div className="mt-10 hidden border-t border-white/10 pt-5 lg:block">
          <p className="truncate text-sm font-medium">{user?.name}</p>
          <p className="mt-1 truncate text-xs text-emerald-50/50">{user?.email}</p>
          <button
            className="mt-4 text-xs font-medium text-emerald-100/70 hover:text-white"
            onClick={() => void handleLogout()}
            type="button"
          >
            Sign out
          </button>
        </div>
      </aside>

      <main className="min-w-0">
        <header className="border-b border-slate-950/10 bg-white px-6 py-4 sm:px-8">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
            <div>
              <label
                className="block text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-slate-400"
                htmlFor="workspace"
              >
                Workspace
              </label>
              <select
                className="mt-1 max-w-64 bg-transparent text-sm font-semibold outline-none"
                id="workspace"
                onChange={(event) => setActiveWorkspaceId(event.target.value)}
                value={activeWorkspaceId}
              >
                {workspaces.map((workspace) => (
                  <option key={workspace.id} value={workspace.id}>
                    {workspace.name} · {workspace.role}
                  </option>
                ))}
              </select>
            </div>
            <button
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50"
              onClick={() => setShowWorkspaceForm((current) => !current)}
              type="button"
            >
              New workspace
            </button>
            <button
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50"
              onClick={() => setShowInvitationForm((current) => !current)}
              type="button"
            >
              Accept invitation
            </button>
            {activeWorkspaceId ? (
              <Link
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50"
                href={`/app/workspaces/${activeWorkspaceId}/governance`}
              >
                Team & audit
              </Link>
            ) : null}
          </div>
        </header>

        <div className="mx-auto max-w-6xl px-6 py-8 sm:px-8 sm:py-12">
          {showInvitationForm ? (
            <form
              className="mb-6 flex gap-3 rounded-xl border border-slate-200 bg-white p-4"
              onSubmit={handleAcceptInvitation}
            >
              <input
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                name="token"
                placeholder="Paste invitation token"
                required
              />
              <button
                className="rounded-lg bg-[#173f35] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                disabled={isSubmitting}
              >
                Join workspace
              </button>
            </form>
          ) : null}
          {showWorkspaceForm ? (
            <form
              className="mb-6 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row"
              onSubmit={handleCreateWorkspace}
            >
              <label className="sr-only" htmlFor="workspace-name">
                Workspace name
              </label>
              <input
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                id="workspace-name"
                maxLength={120}
                name="name"
                placeholder="Workspace name"
                required
              />
              <button
                className="rounded-lg bg-[#173f35] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                disabled={isSubmitting}
                type="submit"
              >
                Create workspace
              </button>
            </form>
          ) : null}

          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#27705e]">
                Workspace portfolio
              </p>
              <h1 className="mt-2 text-4xl font-semibold tracking-[-0.05em]">Projects</h1>
              <p className="mt-2 text-sm text-slate-500">
                Organize analytics work without crossing workspace boundaries.
              </p>
            </div>
            {canCreateProject ? (
              <button
                className="rounded-lg bg-[#173f35] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#205548]"
                onClick={() => setShowProjectForm((current) => !current)}
                type="button"
              >
                New project
              </button>
            ) : null}
          </div>

          {error ? (
            <div
              className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          {showProjectForm ? (
            <form
              className="mt-6 grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              onSubmit={handleCreateProject}
            >
              <div>
                <label className="text-sm font-medium" htmlFor="project-name">
                  Project name
                </label>
                <input
                  className="mt-2 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                  id="project-name"
                  maxLength={160}
                  name="name"
                  required
                />
              </div>
              <div>
                <label className="text-sm font-medium" htmlFor="project-description">
                  Description <span className="font-normal text-slate-400">optional</span>
                </label>
                <textarea
                  className="mt-2 block min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                  id="project-description"
                  maxLength={2000}
                  name="description"
                />
              </div>
              <div className="flex justify-end gap-3">
                <button
                  className="px-3 py-2 text-sm"
                  onClick={() => setShowProjectForm(false)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-lg bg-[#173f35] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                  disabled={isSubmitting}
                  type="submit"
                >
                  {isSubmitting ? 'Creating…' : 'Create project'}
                </button>
              </div>
            </form>
          ) : null}

          <section className="mt-8" aria-busy={isProjectsLoading} aria-label="Projects">
            {isProjectsLoading ? (
              <ProjectListSkeleton />
            ) : projects.length === 0 ? (
              <EmptyProjects
                canCreate={canCreateProject}
                onCreate={() => setShowProjectForm(true)}
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {projects.map((project) => (
                  <article
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_14px_35px_-30px_rgba(15,23,42,0.5)]"
                    key={project.id}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <span className="grid size-9 place-items-center rounded-lg bg-emerald-50 text-sm font-bold text-[#27705e]">
                        P
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-1 text-[0.65rem] font-semibold uppercase tracking-wider text-slate-500">
                        Active
                      </span>
                    </div>
                    <h2 className="mt-5 font-semibold tracking-[-0.025em]">{project.name}</h2>
                    <p className="mt-2 line-clamp-2 min-h-10 text-sm leading-5 text-slate-500">
                      {project.description || 'Ready for secure CSV and XLSX ingestion.'}
                    </p>
                    <p className="mt-5 text-xs text-slate-400">
                      Created{' '}
                      {project.createdAt
                        ? new Date(project.createdAt).toLocaleDateString()
                        : 'recently'}
                    </p>
                    <Link
                      className="mt-5 inline-flex text-sm font-semibold text-[#27705e] hover:text-[#173f35]"
                      href={`/app/workspaces/${activeWorkspaceId}/projects/${project.id}/datasets`}
                    >
                      Open datasets <span aria-hidden="true">→</span>
                    </Link>
                    <Link
                      className="ml-5 mt-5 inline-flex text-sm font-semibold text-[#27705e] hover:text-[#173f35]"
                      href={`/app/workspaces/${activeWorkspaceId}/projects/${project.id}/dashboards`}
                    >
                      Open dashboards <span aria-hidden="true">→</span>
                    </Link>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

function ApplicationLoadingState() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#eef0eb]">
      <p className="text-sm text-slate-500" role="status">
        Loading your workspace…
      </p>
    </main>
  );
}

function ProjectListSkeleton() {
  return (
    <div
      className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
      role="status"
      aria-label="Loading projects"
    >
      {[0, 1, 2].map((item) => (
        <div
          className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white"
          key={item}
        />
      ))}
    </div>
  );
}
