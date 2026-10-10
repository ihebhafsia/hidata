'use client';

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f4f5f1] px-6 text-slate-950">
      <div className="max-w-lg text-center">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-red-700">
          Unexpected error
        </p>
        <h1 className="mt-4 text-4xl font-semibold tracking-[-0.045em]">
          We could not load this view.
        </h1>
        <p className="mt-4 text-slate-600">No data was changed. Try loading the page again.</p>
        <button
          className="mt-8 rounded-lg bg-slate-950 px-4 py-2.5 text-sm font-medium text-white"
          onClick={reset}
          type="button"
        >
          Try again
        </button>
      </div>
    </main>
  );
}
