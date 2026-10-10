export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f4f5f1] px-6 text-slate-950">
      <div className="max-w-lg text-center">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#27705e]">404</p>
        <h1 className="mt-4 text-4xl font-semibold tracking-[-0.045em]">Page not found</h1>
        <p className="mt-4 text-slate-600">The requested HiData route does not exist.</p>
      </div>
    </main>
  );
}
