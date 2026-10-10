'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { apiRequest, getErrorMessage } from '../../../lib/api';
import type { AuthResult } from '../../../lib/contracts';

export function LoginForm({ notice }: { notice?: string | undefined }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    const form = new FormData(event.currentTarget);
    try {
      await apiRequest<AuthResult>('/auth/login', {
        method: 'POST',
        retryAuth: false,
        body: JSON.stringify({
          email: String(form.get('email') ?? '').trim(),
          password: String(form.get('password') ?? ''),
        }),
      });
      router.replace('/app');
      router.refresh();
    } catch (caughtError) {
      setError(getErrorMessage(caughtError));
      setIsSubmitting(false);
    }
  }

  return (
    <div className="w-full">
      <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#27705e]">
        Welcome back
      </p>
      <h2 className="mt-3 text-4xl font-semibold tracking-[-0.05em]">Sign in to HiData</h2>
      <p className="mt-3 text-sm leading-6 text-slate-600">
        Continue to your workspaces and projects.
      </p>

      {notice ? (
        <div
          className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          role="status"
        >
          {notice}
        </div>
      ) : null}

      <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
        <div>
          <label className="text-sm font-medium text-slate-800" htmlFor="email">
            Email address
          </label>
          <input
            autoComplete="email"
            autoFocus
            className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-sm outline-none transition placeholder:text-slate-400 focus:border-[#27705e] focus:ring-4 focus:ring-emerald-700/10"
            id="email"
            name="email"
            placeholder="you@company.com"
            required
            type="email"
          />
        </div>

        <div>
          <div className="flex items-center justify-between gap-4">
            <label className="text-sm font-medium text-slate-800" htmlFor="password">
              Password
            </label>
            <Link
              className="text-sm font-medium text-[#27705e] hover:underline"
              href="/forgot-password"
            >
              Forgot password?
            </Link>
          </div>
          <input
            autoComplete="current-password"
            className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-[#27705e] focus:ring-4 focus:ring-emerald-700/10"
            id="password"
            name="password"
            required
            type="password"
          />
        </div>

        {error ? (
          <div
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            role="alert"
          >
            {error}
          </div>
        ) : null}

        <button
          className="flex w-full items-center justify-center rounded-xl bg-[#173f35] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#205548] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27705e] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          disabled={isSubmitting}
          type="submit"
        >
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      <p className="mt-7 text-center text-sm text-slate-600">
        New to HiData?{' '}
        <Link className="font-semibold text-[#27705e] hover:underline" href="/register">
          Create an account
        </Link>
      </p>
    </div>
  );
}
