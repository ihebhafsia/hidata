import { GovernanceCenter } from './governance-center';

export default async function GovernancePage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  return <GovernanceCenter workspaceId={workspaceId} />;
}
