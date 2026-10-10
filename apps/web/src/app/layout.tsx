import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';

import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'HiData',
    template: '%s · HiData',
  },
  description: 'Trustworthy analytics for real business decisions.',
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  // Reading request headers makes the shell dynamic so Next can propagate the per-request CSP nonce.
  await headers();
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
