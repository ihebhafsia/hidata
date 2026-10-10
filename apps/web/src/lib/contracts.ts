export type WorkspaceRole = 'OWNER' | 'ADMIN' | 'ANALYST' | 'VIEWER';

export interface UserSummary {
  id: string;
  email: string;
  name: string;
  emailVerified?: boolean;
  emailVerifiedAt?: string | null;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug?: string;
  role: WorkspaceRole;
  createdAt?: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  workspaceId: string;
  createdById?: string | null;
  slug?: string;
  description?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export type DatasetStatus = 'UPLOADING' | 'QUEUED' | 'PROCESSING' | 'READY' | 'FAILED';

export type DatasetProfileStatus = 'QUEUED' | 'PROCESSING' | 'READY' | 'FAILED';
export type DatasetIssueSeverity = 'ERROR' | 'WARNING' | 'INFO';
export type DatasetColumnType =
  | 'EMPTY'
  | 'BOOLEAN'
  | 'INTEGER'
  | 'NUMBER'
  | 'DATE'
  | 'DATETIME'
  | 'STRING';

export interface DatasetQualityDimension {
  score: number;
  issueCount: number;
  explanation: string;
}

export interface DatasetQualityReport {
  score: number;
  formula: string;
  weights: {
    completeness: number;
    validity: number;
    uniqueness: number;
    consistency: number;
  };
  dimensions: {
    completeness: DatasetQualityDimension;
    validity: DatasetQualityDimension;
    uniqueness: DatasetQualityDimension;
    consistency: DatasetQualityDimension;
  };
}

export interface DatasetProfileIssue {
  code: string;
  severity: DatasetIssueSeverity;
  message: string;
  column?: string | null;
  count?: number | string | null;
  percentage?: number | null;
}

export interface NumericDistribution {
  kind: 'NUMERIC';
  denominator: number;
  buckets: Array<{
    lower: number;
    upper: number;
    count: number;
  }>;
}

export interface CategoricalDistribution {
  kind: 'CATEGORICAL';
  denominator: number;
  values: Array<{
    value: string | number | boolean | null;
    count: number;
    percentage: number;
  }>;
  truncated: boolean;
}

export type DatasetColumnDistribution = NumericDistribution | CategoricalDistribution;

export interface DatasetColumnProfile {
  id: string;
  name: string;
  position: number;
  inferredType: DatasetColumnType;
  nullCount: number | string;
  nullPercentage: number;
  uniqueCount: number | string;
  cardinality: number;
  minValue: string | number | null;
  maxValue: string | number | null;
  mean: number | null;
  median: number | null;
  standardDeviation: number | null;
  sampleValues: Array<string | number | boolean | null>;
  typeInconsistencyCount: number | string;
  typeInconsistencyPercentage: number;
  typeDistribution: Partial<Record<DatasetColumnType, number>>;
  distribution: DatasetColumnDistribution | null;
}

export interface DatasetProfile {
  id: string;
  datasetVersionId: string;
  status: DatasetProfileStatus;
  profiledSheet: string | null;
  availableSheets: string[];
  rowCount: number;
  columnCount: number;
  duplicateRowCount: number | string;
  duplicateRowPercentage: number;
  quality: DatasetQualityReport | null;
  issues: DatasetProfileIssue[];
  columns: DatasetColumnProfile[];
  errorCode: string | null;
  errorMessage: string | null;
  completedAt: string | null;
}

export interface DatasetVersionSummary {
  id: string;
  parentVersionId: string | null;
  kind: string;
  versionNumber: number;
  originalFilename: string;
  mimeType: string;
  fileExtension: string;
  sizeBytes: string;
  checksumSha256: string;
  rowCount?: number | null;
  columnCount?: number | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  cleaningOperations: Array<{
    id: string;
    position: number;
    operation: string;
    columnName: string | null;
    parameters: Record<string, unknown>;
    estimatedRows: number;
    affectedRows: number;
  }>;
}

export interface DatasetSummary {
  id: string;
  workspaceId: string;
  projectId: string;
  name: string;
  status: DatasetStatus;
  errorCode?: string | null;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
  versions: DatasetVersionSummary[];
  profile?: DatasetProfile | null;
}

export interface AuthResult {
  user?: UserSummary;
}

export type CollectionPayload<TItem> =
  | TItem[]
  | {
      items?: TItem[];
      projects?: TItem[];
      workspaces?: TItem[];
    };
