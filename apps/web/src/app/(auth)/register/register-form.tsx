'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { apiRequest, getErrorMessage } from '../../../lib/api';
import type { AuthResult } from '../../../lib/contracts';

export function RegisterForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') ?? '');
    const confirmation = String(form.get('passwordConfirmation') ?? '');
    if (password !== confirmation) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      await apiRequest<AuthResult>('/auth/register', {
        method: 'POST',
        retryAuth: false,
        body: JSON.stringify({
          name: String(form.get('name') ?? '').trim(),
          email: String(form.get('email') ?? '').trim(),
          password,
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
        Get started
      </p>
      <h2 className="mt-3 text-4xl font-semibold tracking-[-0.05em]">Create your account</h2>
      <p className="mt-3 text-sm leading-6 text-slate-600">
        Set up your secure HiData profile in a few seconds.
      </p>

      <form className="mt-8 space-y-4" onSubmit={handleSubmit}>
        <div>
          <label className="text-sm font-medium text-slate-800" htmlFor="name">
            Full name
          </label>
          <input
            autoComplete="name"
            autoFocus
            className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-[#27705e] focus:ring-4 focus:ring-emerald-700/10"
            id="name"
            maxLength={120}
            name="name"
            required
            type="text"
          />
        </div>

        <div>
          <label className="text-sm font-medium text-slate-800" htmlFor="email">
            Work email
          </label>
          <input
            autoComplete="email"
            className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-[#27705e] focus:ring-4 focus:ring-emerald-700/10"
            id="email"
            name="email"
            placeholder="you@company.com"
            required
            type="email"
          />
        </div>

        <div>
          <label className="text-sm font-medium text-slate-800" htmlFor="password">
            Password
          </label>
          <input
            aria-describedby="password-help"
            autoComplete="new-password"
            className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-[#27705e] focus:ring-4 focus:ring-emerald-700/10"
            id="password"
            minLength={12}
            name="password"
            required
            type="password"
          />
          <p className="mt-1.5 text-xs text-slate-500" id="password-help">
            Use at least 12 characters.
          </p>
        </div>

        <div>
          <label className="text-sm font-medium text-slate-800" htmlFor="passwordConfirmation">
            Confirm password
          </label>
          <input
            autoComplete="new-password"
            className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-[#27705e] focus:ring-4 focus:ring-emerald-700/10"
            id="passwordConfirmation"
            minLength={12}
            name="passwordConfirmation"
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
          className="mt-2 flex w-full items-center justify-center rounded-xl bg-[#173f35] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#205548] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27705e] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          disabled={isSubmitting}
          type="submit"
        >
          {isSubmitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <p className="mt-7 text-center text-sm text-slate-600">
        Already have an account?{' '}
        <Link className="font-semibold text-[#27705e] hover:underline" href="/login">
          Sign in
        </Link>
      </p>
    </div>
  );
}
