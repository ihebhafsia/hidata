export const REQUEST_ID_HEADER = 'x-request-id' as const;

export type EnvironmentName = 'development' | 'test' | 'staging' | 'production';

export type LivenessStatus = 'healthy';
export type ReadinessStatus = 'ready' | 'not_ready';
export type DependencyStatus = 'up' | 'down';

export interface HealthResponse {
  status: LivenessStatus;
  service: string;
  version: string;
}

export interface ReadinessCheck {
  status: DependencyStatus;
  detail: string | null;
  latency_ms?: number;
}

export interface ReadinessResponse {
  status: ReadinessStatus;
  service: string;
  version: string;
  checks: Record<string, ReadinessCheck>;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  request_id: string;
  details: Record<string, unknown> | null;
}

export interface ApiErrorResponse {
  error: ApiErrorDetail;
}

export interface ApiResponse<TData> {
  data: TData;
  meta?: Record<string, unknown>;
}

export type WorkspaceRole = 'OWNER' | 'ADMIN' | 'ANALYST' | 'VIEWER';

export interface UserSummary {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  role: WorkspaceRole;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectSummary {
  id: string;
  workspaceId: string;
  createdById: string | null;
  name: string;
  slug: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export type DatasetStatus = 'UPLOADING' | 'QUEUED' | 'PROCESSING' | 'READY' | 'FAILED';
export type DatasetVersionKind = 'ORIGINAL' | 'CLEANED';
export type DatasetProfileStatus = 'QUEUED' | 'PROCESSING' | 'READY' | 'FAILED';
export type DatasetInferredType =
  | 'EMPTY'
  | 'BOOLEAN'
  | 'INTEGER'
  | 'NUMBER'
  | 'DATE'
  | 'DATETIME'
  | 'STRING';
export type DatasetIssueSeverity = 'INFO' | 'WARNING' | 'ERROR';
export type JsonScalar = string | number | boolean | null;

export interface QualityDimension {
  score: number;
  issueCount: number;
  explanation: string;
}

export interface DatasetQuality {
  score: number;
  formula: string;
  weights: Record<'completeness' | 'validity' | 'uniqueness' | 'consistency', number>;
  dimensions: Record<'completeness' | 'validity' | 'uniqueness' | 'consistency', QualityDimension>;
}

export interface DatasetQualityIssue {
  code: string;
  severity: DatasetIssueSeverity;
  message: string;
  column: string | null;
  count: number | null;
  percentage: number | null;
}

export interface NumericDistribution {
  kind: 'NUMERIC';
  denominator: number;
  buckets: Array<{ lower: number; upper: number; count: number }>;
}

export interface CategoricalDistribution {
  kind: 'CATEGORICAL';
  denominator: number;
  values: Array<{ value: JsonScalar; count: number; percentage: number }>;
  truncated: boolean;
}

export type DatasetDistribution = NumericDistribution | CategoricalDistribution;

export interface DatasetColumnProfile {
  id: string;
  name: string;
  position: number;
  inferredType: DatasetInferredType;
  nullCount: number;
  nullPercentage: number;
  uniqueCount: number;
  cardinality: number;
  minValue: JsonScalar;
  maxValue: JsonScalar;
  mean: number | null;
  median: number | null;
  standardDeviation: number | null;
  sampleValues: JsonScalar[];
  typeInconsistencyCount: number;
  typeInconsistencyPercentage: number;
  typeDistribution: Partial<Record<DatasetInferredType, number>>;
  distribution: DatasetDistribution | null;
}

export interface DatasetProfileSummary {
  id: string;
  datasetVersionId: string;
  status: DatasetProfileStatus;
  profiledSheet: string | null;
  availableSheets: string[];
  rowCount: number | null;
  columnCount: number | null;
  duplicateRowCount: number | null;
  duplicateRowPercentage: number | null;
  quality: DatasetQuality | null;
  issues: DatasetQualityIssue[];
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DatasetProfile extends DatasetProfileSummary {
  columns: DatasetColumnProfile[];
}

export interface DatasetVersionSummary {
  id: string;
  parentVersionId: string | null;
  kind: DatasetVersionKind;
  versionNumber: number;
  originalFilename: string;
  mimeType: string;
  fileExtension: '.csv' | '.xlsx';
  sizeBytes: string;
  checksumSha256: string;
  rowCount: number | null;
  columnCount: number | null;
  metadata: unknown;
  metadataExtractedAt: string | null;
  createdAt: string;
  cleaningOperations: Array<{
    id: string;
    position: number;
    operation: string;
    columnName: string | null;
    parameters: unknown;
    estimatedRows: number;
    affectedRows: number;
  }>;
}

export interface DatasetSummary {
  id: string;
  workspaceId: string;
  projectId: string;
  createdById: string;
  name: string;
  status: DatasetStatus;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  versions: DatasetVersionSummary[];
  profile: DatasetProfileSummary | DatasetProfile | null;
}

export interface AuthSessionResponse {
  user: UserSummary;
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshTokenExpiresAt: string;
  workspace?: WorkspaceSummary;
}
