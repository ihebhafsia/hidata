'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';

import { apiRequest, getErrorMessage } from '../../../lib/api';

export function ForgotPasswordForm() {
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isComplete, setIsComplete] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    const form = new FormData(event.currentTarget);

    try {
      await apiRequest<unknown>('/auth/password/forgot', {
        method: 'POST',
        retryAuth: false,
        body: JSON.stringify({ email: String(form.get('email') ?? '').trim() }),
      });
      setIsComplete(true);
    } catch (caughtError) {
      setError(getErrorMessage(caughtError));
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isComplete) {
    return (
      <div className="w-full" role="status">
        <span className="grid size-12 place-items-center rounded-full bg-emerald-100 text-xl text-emerald-800">
          ✓
        </span>
        <h2 className="mt-6 text-4xl font-semibold tracking-[-0.05em]">Check your email</h2>
        <p className="mt-4 text-sm leading-6 text-slate-600">
          If an account matches that address, we sent instructions to reset its password. The link
          will expire for your security.
        </p>
        <Link
          className="mt-8 inline-flex rounded-xl bg-[#173f35] px-5 py-3 text-sm font-semibold text-white hover:bg-[#205548]"
          href="/login"
        >
          Return to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full">
      <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#27705e]">
        Account recovery
      </p>
      <h2 className="mt-3 text-4xl font-semibold tracking-[-0.05em]">Reset your password</h2>
      <p className="mt-3 text-sm leading-6 text-slate-600">
        Enter your account email and we will send reset instructions if it matches an account.
      </p>

      <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
        <div>
          <label className="text-sm font-medium text-slate-800" htmlFor="email">
            Email address
          </label>
          <input
            autoComplete="email"
            autoFocus
            className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-[#27705e] focus:ring-4 focus:ring-emerald-700/10"
            id="email"
            name="email"
            required
            type="email"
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
          className="flex w-full items-center justify-center rounded-xl bg-[#173f35] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#205548] disabled:cursor-not-allowed disabled:opacity-60"
          disabled={isSubmitting}
          type="submit"
        >
          {isSubmitting ? 'Sending instructions…' : 'Send reset instructions'}
        </button>
      </form>

      <Link
        className="mt-7 inline-flex text-sm font-semibold text-[#27705e] hover:underline"
        href="/login"
      >
        ← Back to sign in
      </Link>
    </div>
  );
}
