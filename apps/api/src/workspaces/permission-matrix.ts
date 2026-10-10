import type { WorkspaceRole } from '../auth/auth.types';

export const WORKSPACE_PERMISSIONS = {
  OWNER: [
    'workspace.settings.manage',
    'members.invite',
    'members.manage',
    'audit.read',
    'projects.write',
    'datasets.write',
    'queries.visual',
    'queries.sql',
    'dashboards.write',
    'reports.write',
    'ai.use',
  ],
  ADMIN: [
    'workspace.settings.manage',
    'members.invite',
    'members.manage',
    'audit.read',
    'projects.write',
    'datasets.write',
    'queries.visual',
    'queries.sql',
    'dashboards.write',
    'reports.write',
    'ai.use',
  ],
  ANALYST: [
    'projects.write',
    'datasets.write',
    'queries.visual',
    'queries.sql',
    'dashboards.write',
    'reports.write',
    'ai.use',
  ],
  VIEWER: ['projects.read', 'datasets.read', 'queries.visual', 'dashboards.read', 'reports.read'],
} as const satisfies Record<WorkspaceRole, readonly string[]>;

export const PERMISSION_MATRIX = {
  resources: {
    projects: {
      read: ['OWNER', 'ADMIN', 'ANALYST', 'VIEWER'],
      write: ['OWNER', 'ADMIN', 'ANALYST'],
    },
    datasets: {
      read: ['OWNER', 'ADMIN', 'ANALYST', 'VIEWER'],
      write: ['OWNER', 'ADMIN', 'ANALYST'],
    },
    datasetVersions: {
      read: ['OWNER', 'ADMIN', 'ANALYST', 'VIEWER'],
      write: ['OWNER', 'ADMIN', 'ANALYST'],
    },
    queries: {
      visual: ['OWNER', 'ADMIN', 'ANALYST', 'VIEWER'],
      sql: ['OWNER', 'ADMIN', 'ANALYST'],
    },
    dashboards: {
      read: ['OWNER', 'ADMIN', 'ANALYST', 'VIEWER'],
      write: ['OWNER', 'ADMIN', 'ANALYST'],
    },
    reports: {
      read: ['OWNER', 'ADMIN', 'ANALYST', 'VIEWER'],
      write: ['OWNER', 'ADMIN', 'ANALYST'],
    },
    aiConversations: { use: ['OWNER', 'ADMIN', 'ANALYST'], readOwn: ['OWNER', 'ADMIN', 'ANALYST'] },
    settings: { manage: ['OWNER', 'ADMIN'] },
    team: { manage: ['OWNER', 'ADMIN'], assignOwner: ['OWNER'], auditRead: ['OWNER', 'ADMIN'] },
  },
} as const;
