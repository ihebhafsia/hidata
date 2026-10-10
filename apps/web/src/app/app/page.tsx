import type { Metadata } from 'next';

import { ApplicationShell } from './application-shell';

export const metadata: Metadata = { title: 'Projects' };

export default function ApplicationPage() {
  return <ApplicationShell />;
}
