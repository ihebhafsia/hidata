'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';

import { apiRequest, getErrorMessage } from '../../../../../lib/api';
import type { WorkspaceRole } from '../../../../../lib/contracts';

interface TeamState {
  role: WorkspaceRole;
  permissions: string[];
  permissionMatrix: { resources: Record<string, Record<string, readonly string[]>> };
  members: Array<{
    id: string;
    role: WorkspaceRole;
    joinedAt: string;
    user: { id: string; name: string; email: string };
  }>;
  invitations: Array<{ id: string; email: string; role: WorkspaceRole; expiresAt: string }>;
}

interface AuditPage {
  items: Array<{
    id: string;
    action: string;
    targetType: string | null;
    createdAt: string;
    actor: { name: string; email: string } | null;
  }>;
  nextCursor: string | null;
}

const roles: WorkspaceRole[] = ['OWNER', 'ADMIN', 'ANALYST', 'VIEWER'];

export function GovernanceCenter({ workspaceId }: { workspaceId: string }) {
  const [team, setTeam] = useState<TeamState | null>(null);
  const [audit, setAudit] = useState<AuditPage | null>(null);
  const [inviteToken, setInviteToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const state = await apiRequest<TeamState>(`/workspaces/${workspaceId}/team`);
      setTeam(state);
      if (state.role === 'OWNER' || state.role === 'ADMIN')
        setAudit(await apiRequest<AuditPage>(`/workspaces/${workspaceId}/audit-logs`));
    } catch (caught) {
      setError(getErrorMessage(caught));
    }
  }, [workspaceId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    try {
      const result = await apiRequest<{ token: string }>(`/workspaces/${workspaceId}/invitations`, {
        method: 'POST',
        body: JSON.stringify({ email: form.get('email'), role: form.get('role') }),
      });
      setInviteToken(result.token);
      event.currentTarget.reset();
      await load();
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(memberId: string, role: WorkspaceRole) {
    setError(null);
    try {
      await apiRequest(`/workspaces/${workspaceId}/members/${memberId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      await load();
    } catch (caught) {
      setError(getErrorMessage(caught));
    }
  }

  async function remove(memberId: string) {
    setError(null);
    try {
      await apiRequest(`/workspaces/${workspaceId}/members/${memberId}`, { method: 'DELETE' });
      await load();
    } catch (caught) {
      setError(getErrorMessage(caught));
    }
  }

  if (!team)
    return (
      <main className="min-h-screen bg-[#eef0eb] p-8 text-sm text-slate-500">
        Loading governance…
      </main>
    );
  const canManage = team.role === 'OWNER' || team.role === 'ADMIN';
  return (
    <main className="min-h-screen bg-[#eef0eb] px-6 py-10 text-slate-950">
      <div className="mx-auto max-w-6xl">
        <Link className="text-sm font-semibold text-[#27705e]" href="/app">
          ← Projects
        </Link>
        <h1 className="mt-5 text-4xl font-semibold tracking-[-0.05em]">Team & audit</h1>
        <p className="mt-2 text-sm text-slate-500">
          Workspace membership, explicit permissions, and security-relevant activity.
        </p>
        {error ? (
          <p
            className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            role="alert"
          >
            {error}
          </p>
        ) : null}
        {canManage ? (
          <form
            className="mt-8 grid gap-3 rounded-2xl bg-white p-5 shadow-sm sm:grid-cols-[1fr_10rem_auto]"
            onSubmit={invite}
          >
            <input
              aria-label="Invitee email"
              className="rounded-lg border border-slate-300 px-3 py-2"
              name="email"
              placeholder="colleague@example.com"
              required
              type="email"
            />
            <select
              aria-label="Invitation role"
              className="rounded-lg border border-slate-300 px-3 py-2"
              defaultValue="ANALYST"
              name="role"
            >
              {roles.map((role) => (
                <option key={role}>{role}</option>
              ))}
            </select>
            <button
              className="rounded-lg bg-[#173f35] px-4 py-2 font-semibold text-white disabled:opacity-50"
              disabled={busy}
            >
              Invite member
            </button>
          </form>
        ) : null}
        {inviteToken ? (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
            <strong>One-time invitation token:</strong>{' '}
            <code className="break-all">{inviteToken}</code>
            <p className="mt-1 text-xs text-amber-800">
              Share securely. HiData stores only its hash.
            </p>
          </div>
        ) : null}
        <section className="mt-8 overflow-hidden rounded-2xl bg-white shadow-sm">
          <h2 className="border-b p-5 text-xl font-semibold">Members</h2>
          <div className="divide-y">
            {team.members.map((member) => (
              <div className="flex flex-wrap items-center gap-4 p-5" key={member.id}>
                <div className="min-w-48 flex-1">
                  <p className="font-medium">{member.user.name}</p>
                  <p className="text-sm text-slate-500">{member.user.email}</p>
                </div>
                {canManage ? (
                  <>
                    <select
                      aria-label={`Role for ${member.user.email}`}
                      className="rounded-lg border px-3 py-2 text-sm"
                      onChange={(event) =>
                        void changeRole(member.id, event.target.value as WorkspaceRole)
                      }
                      value={member.role}
                    >
                      {roles.map((role) => (
                        <option key={role}>{role}</option>
                      ))}
                    </select>
                    <button
                      className="text-sm font-semibold text-red-700"
                      onClick={() => void remove(member.id)}
                      type="button"
                    >
                      Remove
                    </button>
                  </>
                ) : (
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">
                    {member.role}
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
        <section className="mt-8 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-xl font-semibold">Permission matrix</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="py-2">Resource</th>
                  <th>Capability</th>
                  <th>Roles</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(team.permissionMatrix.resources).flatMap(
                  ([resource, capabilities]) =>
                    Object.entries(capabilities).map(([capability, allowed]) => (
                      <tr className="border-t" key={`${resource}-${capability}`}>
                        <td className="py-2 font-medium">{resource}</td>
                        <td>{capability}</td>
                        <td>{allowed.join(', ')}</td>
                      </tr>
                    )),
                )}
              </tbody>
            </table>
          </div>
        </section>
        {audit ? (
          <section className="mt-8 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="text-xl font-semibold">Audit log</h2>
            <div className="mt-4 divide-y">
              {audit.items.map((item) => (
                <div className="grid gap-1 py-3 text-sm sm:grid-cols-[1fr_1fr_auto]" key={item.id}>
                  <span className="font-medium">{item.action}</span>
                  <span className="text-slate-500">{item.actor?.email ?? 'System'}</span>
                  <time className="text-slate-400">
                    {new Date(item.createdAt).toLocaleString()}
                  </time>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
