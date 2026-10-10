import Link from 'next/link';

export function Brand({ href = '/' }: { href?: string }) {
  return (
    <Link
      className="inline-flex items-center gap-3 rounded-lg font-semibold tracking-[-0.03em] text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27705e] focus-visible:ring-offset-4"
      href={href}
    >
      <span className="grid size-9 place-items-center rounded-lg bg-[#173f35] text-sm font-black text-white shadow-sm">
        H
      </span>
      <span className="text-lg">HiData</span>
    </Link>
  );
}
