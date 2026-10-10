import type { Metadata } from 'next';

import { DashboardBuilder } from './dashboard-builder';

export const metadata: Metadata = { title: 'Dashboard Builder' };

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ workspaceId: string; projectId: string; dashboardId: string }>;
}) {
  return <DashboardBuilder {...await params} />;
}
