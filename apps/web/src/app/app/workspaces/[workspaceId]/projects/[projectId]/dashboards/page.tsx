import type { Metadata } from 'next';

import { DashboardList } from './dashboard-list';

export const metadata: Metadata = { title: 'Dashboards' };

export default async function DashboardsPage({
  params,
}: {
  params: Promise<{ workspaceId: string; projectId: string }>;
}) {
  return <DashboardList {...await params} />;
}
