export default function ApplicationLoading() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#eef0eb] text-slate-950">
      <div className="text-center" role="status">
        <span className="mx-auto block size-8 animate-pulse rounded-lg bg-[#173f35]" />
        <p className="mt-4 text-sm text-slate-600">Loading your workspace…</p>
      </div>
    </main>
  );
}
