import type { Metadata } from 'next';

import { DatasetDetail } from './dataset-detail';

export const metadata: Metadata = { title: 'Dataset details' };

interface DatasetDetailPageProps {
  params: Promise<{ workspaceId: string; projectId: string; datasetId: string }>;
}

export default async function DatasetDetailPage({ params }: DatasetDetailPageProps) {
  const route = await params;
  return <DatasetDetail {...route} />;
}
