import type { Metadata } from 'next';

import { DatasetWorkspace } from './dataset-workspace';

export const metadata: Metadata = { title: 'Datasets' };

interface DatasetsPageProps {
  params: Promise<{ workspaceId: string; projectId: string }>;
}

export default async function DatasetsPage({ params }: DatasetsPageProps) {
  const { workspaceId, projectId } = await params;
  return <DatasetWorkspace projectId={projectId} workspaceId={workspaceId} />;
}
