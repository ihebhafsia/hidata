import Link from 'next/link';

const capabilities = [
  ['01', 'Profile', 'Understand shape, types, quality, and distributions.'],
  ['02', 'Transform', 'Clean data through reproducible immutable versions.'],
  ['03', 'Explore', 'Query safely with visual controls or constrained SQL.'],
  ['04', 'Explain', 'Ask grounded questions and inspect every calculation.'],
] as const;

export default function HomePage() {
  return (
    <main className="marketing-page min-h-screen overflow-hidden bg-[#f7f8fc] text-slate-950">
      <div className="mx-auto max-w-[88rem] px-5 sm:px-8 lg:px-12">
        <header className="flex h-20 items-center justify-between border-b border-slate-200/80">
          <Link className="flex items-center gap-2.5 font-semibold tracking-[-0.03em]" href="/">
            <span className="app-logo-mark"><span /><span /><span /></span>
            <span>HiData</span>
          </Link>
          <nav aria-label="Public navigation" className="hidden items-center gap-7 text-sm text-slate-500 sm:flex">
            <a className="hover:text-slate-950" href="#platform">Platform</a>
            <a className="hover:text-slate-950" href="#trust">Trust</a>
            <Link className="hover:text-slate-950" href="/login">Sign in</Link>
            <Link className="rounded-lg bg-[#5b4df6] px-4 py-2.5 font-semibold text-white shadow-[0_8px_22px_-12px_rgba(91,77,246,0.9)] hover:bg-[#4938ea]" href="/register">Start analyzing</Link>
          </nav>
          <Link className="rounded-lg bg-[#5b4df6] px-4 py-2.5 text-sm font-semibold text-white sm:hidden" href="/register">Get started</Link>
        </header>

        <section className="relative grid items-center gap-14 py-16 lg:grid-cols-[0.9fr_1.1fr] lg:py-24">
          <div className="absolute -right-40 top-0 -z-0 size-[34rem] rounded-full bg-violet-200/35 blur-3xl" />
          <div className="relative z-10">
            <div className="inline-flex items-center gap-2 rounded-full border border-violet-200 bg-white px-3 py-1.5 text-xs font-semibold text-violet-700 shadow-sm">
              <span className="size-1.5 rounded-full bg-violet-500" /> Evidence-first analytics
            </div>
            <h1 className="mt-7 max-w-3xl text-5xl font-semibold leading-[0.98] tracking-[-0.06em] sm:text-6xl xl:text-7xl">
              Go from messy data to <span className="text-[#5b4df6]">clear decisions.</span>
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-slate-600">
              Profile, clean, explore, visualize, and explain business data in one secure workspace—with immutable lineage behind every answer.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link className="rounded-lg bg-[#5b4df6] px-5 py-3 text-sm font-semibold text-white shadow-[0_12px_30px_-15px_rgba(91,77,246,0.95)] hover:-translate-y-0.5 hover:bg-[#4938ea]" href="/register">Create your workspace <span aria-hidden="true">→</span></Link>
              <Link className="rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:border-slate-400 hover:bg-slate-50" href="/login">Open HiData</Link>
            </div>
            <div id="trust" className="mt-10 flex flex-wrap gap-x-7 gap-y-2 text-xs font-medium text-slate-500">
              <span>✓ Immutable originals</span><span>✓ Workspace isolation</span><span>✓ Verified calculations</span>
            </div>
          </div>

          <div className="relative z-10 lg:pl-4" aria-label="HiData product preview">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_35px_90px_-35px_rgba(30,41,59,0.35)]">
              <div className="grid min-h-[31rem] grid-cols-[4.5rem_1fr] sm:grid-cols-[9rem_1fr]">
                <div className="bg-[#090e1a] p-3 text-white sm:p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold"><span className="app-logo-mark scale-75"><span /><span /><span /></span><span className="hidden sm:inline">HiData</span></div>
                  <div className="mt-8 space-y-2">
                    {['Overview', 'Datasets', 'Cleaning', 'Explore', 'Analytics', 'Dashboards', 'AI Analyst'].map((item, index) => <div className={`rounded-md px-2 py-2 text-[0.62rem] ${index === 0 ? 'bg-violet-600/35 text-white' : 'text-slate-500'}`} key={item}>{item}</div>)}
                  </div>
                </div>
                <div className="min-w-0 bg-[#f7f8fc] p-4 sm:p-6">
                  <div className="flex items-start justify-between gap-4"><div><p className="text-lg font-semibold tracking-[-0.03em]">Analytics workspace</p><p className="mt-1 text-[0.65rem] text-slate-500">Real data, transparent methodology.</p></div><div className="rounded-md bg-[#5b4df6] px-3 py-2 text-[0.62rem] font-semibold text-white">Upload dataset</div></div>
                  <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">{['Datasets', 'Projects', 'Analyses', 'Insights'].map((item) => <div className="rounded-lg border border-slate-200 bg-white p-3" key={item}><p className="text-[0.6rem] text-slate-400">{item}</p><div className="mt-3 h-3 w-10 rounded bg-slate-200" /></div>)}</div>
                  <div className="mt-3 grid gap-3 xl:grid-cols-[1.45fr_0.75fr]">
                    <div className="rounded-lg border border-slate-200 bg-white p-4"><div className="flex justify-between text-[0.65rem]"><strong>Revenue overview</strong><span className="text-slate-400">12 months</span></div><svg className="mt-5 h-32 w-full" viewBox="0 0 360 120" role="img" aria-label="Example analytical trend"><defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7668fa" stopOpacity=".3"/><stop offset="1" stopColor="#7668fa" stopOpacity="0"/></linearGradient></defs><path d="M0 92 C40 85 48 67 82 74 S132 48 164 57 S214 30 248 43 S304 17 360 25 L360 120 L0 120Z" fill="url(#area)"/><path d="M0 92 C40 85 48 67 82 74 S132 48 164 57 S214 30 248 43 S304 17 360 25" fill="none" stroke="#6657f5" strokeWidth="3"/></svg></div>
                    <div className="rounded-lg border border-slate-200 bg-white p-4"><strong className="text-[0.65rem]">Quality profile</strong><div className="mx-auto mt-6 grid size-24 place-items-center rounded-full border-[10px] border-violet-100 border-t-violet-500"><span className="text-sm font-bold text-slate-700">Explainable</span></div><div className="mt-6 space-y-2">{[78, 92, 64].map((width) => <div className="h-1.5 rounded bg-slate-100" key={width}><div className="h-full rounded bg-violet-400" style={{ width: `${width}%` }} /></div>)}</div></div>
                  </div>
                  <div className="mt-3 rounded-lg border border-slate-200 bg-white p-4"><div className="flex items-center justify-between text-[0.65rem]"><strong>Recent datasets</strong><span className="text-violet-600">View all</span></div><div className="mt-3 divide-y divide-slate-100">{['sales_2026.xlsx', 'customers.csv', 'inventory.xlsx'].map((name, index) => <div className="flex items-center gap-3 py-2 text-[0.62rem]" key={name}><span className="grid size-5 place-items-center rounded bg-emerald-50 text-emerald-600">▦</span><span className="font-medium">{name}</span><span className="ml-auto rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">{index === 1 ? 'Processing' : 'Ready'}</span></div>)}</div></div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="platform" className="border-t border-slate-200 py-16 lg:py-20">
          <div className="mb-10 max-w-2xl"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#5b4df6]">One analytical system</p><h2 className="mt-3 text-3xl font-semibold tracking-[-0.045em]">A rigorous workflow from raw file to executive evidence.</h2></div>
          <div className="grid gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:grid-cols-2 lg:grid-cols-4">{capabilities.map(([number, title, description]) => <article className="bg-white p-6" key={number}><span className="font-mono text-xs text-violet-500">{number}</span><h3 className="mt-8 font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-slate-500">{description}</p></article>)}</div>
        </section>

        <footer className="flex flex-col gap-3 border-t border-slate-200 py-8 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between"><span>HiData · Evidence-first business analytics</span><span>Secure by design · Built for accountable decisions</span></footer>
      </div>
    </main>
  );
}
