import type { ReactNode } from 'react';

import { Brand } from '../../components/brand';

export default function AuthenticationLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <main className="auth-shell min-h-screen bg-[#f7f8fc] text-slate-950 lg:grid lg:grid-cols-[minmax(0,1.08fr)_minmax(27rem,0.72fr)]">
      <section className="relative hidden overflow-hidden bg-[#090e1a] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-28 -top-24 size-96 rounded-full bg-violet-600/15 blur-3xl" />
        <div className="absolute bottom-20 left-1/3 size-72 rounded-full bg-blue-500/10 blur-3xl" />
        <div className="relative">
          <Brand href="/" />
        </div>
        <div className="relative max-w-xl pb-8">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-violet-300">
            Evidence-first analytics
          </p>
          <h1 className="mt-5 text-5xl font-semibold leading-[1.02] tracking-[-0.055em]">
            Your data. Clear answers. Defensible decisions.
          </h1>
          <p className="mt-6 max-w-lg text-base leading-7 text-slate-300">
            Upload, profile, clean, explore, and explain business data while preserving every
            version and every piece of supporting evidence.
          </p>
          <div className="mt-10 grid max-w-lg grid-cols-3 gap-3 text-xs text-slate-400">
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4"><strong className="block text-sm text-white">Immutable</strong><span>Version lineage</span></div>
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4"><strong className="block text-sm text-white">Grounded</strong><span>AI evidence</span></div>
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4"><strong className="block text-sm text-white">Isolated</strong><span>Workspace RBAC</span></div>
          </div>
        </div>
        <p className="relative text-xs text-slate-500">Security, lineage, and provenance by design.</p>
      </section>

      <section className="flex min-h-screen flex-col px-6 py-7 sm:px-10 lg:px-14 lg:py-10">
        <div className="lg:hidden">
          <Brand href="/" />
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 items-center py-12">{children}</div>
      </section>
    </main>
  );
}
