import { createHash } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request, { type SuperAgentTest } from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type {
  DatasetProfileResult,
  FileInspection,
} from '../src/infrastructure/analytics-client.service';
import type { DatabaseService } from '../src/infrastructure/database.service';

const databaseUrl =
  process.env.DATABASE_URL ??
  'postgresql://hidata:hidata_local@localhost:5432/hidata?schema=public';

let app: INestApplication;
let database: DatabaseService;
let owner: SuperAgentTest;
let outsider: SuperAgentTest;
let workspaceId: string;
let projectId: string;
let ownerId: string;
let outsiderId: string;
let datasetId: string;
let versionId: string;
let profileMock: ReturnType<typeof vi.fn>;
const storedObjects = new Map<string, Buffer>();

function inspection(body: Buffer, filename: string): FileInspection {
  const xlsx = filename.toLowerCase().endsWith('.xlsx');
  return {
    file_type: xlsx ? 'XLSX' : 'CSV',
    mime_type: xlsx
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : 'text/csv',
    size_bytes: body.byteLength,
    sha256: createHash('sha256').update(body).digest('hex'),
    row_count: 1,
    column_count: 2,
    columns: ['name', 'value'],
    sheet_names: xlsx ? ['Sheet1'] : [],
    sheets: xlsx
      ? [{ name: 'Sheet1', row_count: 1, column_count: 2, columns: ['name', 'value'] }]
      : [],
  };
}

function profile(filename: string): DatasetProfileResult {
  const xlsx = filename.toLowerCase().endsWith('.xlsx');
  return {
    file_type: xlsx ? 'XLSX' : 'CSV',
    profiled_sheet: xlsx ? 'Sheet1' : null,
    available_sheets: xlsx ? ['Sheet1'] : [],
    row_count: 1,
    column_count: 2,
    duplicate_row_count: 0,
    duplicate_row_percentage: 0,
    quality: {
      score: 100,
      formula: '0.35 * completeness + 0.30 * validity + 0.15 * uniqueness + 0.20 * consistency',
      weights: { completeness: 0.35, validity: 0.3, uniqueness: 0.15, consistency: 0.2 },
      dimensions: {
        completeness: { score: 100, issue_count: 0, explanation: '2 of 2 cells are non-null.' },
        validity: { score: 100, issue_count: 0, explanation: '2 of 2 values are valid.' },
        uniqueness: { score: 100, issue_count: 0, explanation: '1 of 1 rows is distinct.' },
        consistency: { score: 100, issue_count: 0, explanation: '2 of 2 columns are consistent.' },
      },
    },
    issues: [],
    columns: ['name', 'value'].map((name, position) => ({
      name,
      position,
      inferred_type: position === 0 ? ('STRING' as const) : ('INTEGER' as const),
      null_count: 0,
      null_percentage: 0,
      unique_count: 1,
      cardinality: 1,
      min_value: position === 0 ? null : 1,
      max_value: position === 0 ? null : 1,
      mean: position === 0 ? null : 1,
      median: position === 0 ? null : 1,
      standard_deviation: position === 0 ? null : 0,
      sample_values: position === 0 ? ['alpha'] : [1],
      type_inconsistency_count: 0,
      type_inconsistency_percentage: 0,
      type_distribution: position === 0 ? { STRING: 1 } : { INTEGER: 1 },
      distribution: null,
    })),
  };
}

async function clearDatabase(): Promise<void> {
  await database.auditLog.deleteMany();
  await database.workspaceInvitation.deleteMany();
  await database.reportArtifact.deleteMany();
  await database.report.deleteMany();
  await database.job.deleteMany();
  await database.anomaly.deleteMany();
  await database.insight.deleteMany();
  await database.analysis.deleteMany();
  await database.aiUsageLog.deleteMany();
  await database.aiMessage.deleteMany();
  await database.aiConversation.deleteMany();
  await database.queryHistory.deleteMany();
  await database.dashboardWidget.deleteMany();
  await database.dashboard.deleteMany();
  await database.datasetVersion.deleteMany();
  await database.dataset.deleteMany();
  await database.project.deleteMany();
  await database.workspaceMember.deleteMany();
  await database.workspace.deleteMany();
  await database.emailVerificationToken.deleteMany();
  await database.passwordResetToken.deleteMany();
  await database.refreshToken.deleteMany();
  await database.user.deleteMany();
}

beforeAll(async () => {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: databaseUrl,
    REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
    RATE_LIMIT_MAX_REQUESTS: '10000',
    AUTH_RATE_LIMIT_MAX_REQUESTS: '1000',
    JWT_ACCESS_SECRET: 'dataset-integration-secret-at-least-thirty-two-characters',
    ANALYTICS_SERVICE_TOKEN: 'dataset-analytics-token-at-least-thirty-two-characters',
    OBJECT_STORAGE_ACCESS_KEY: 'integration-key',
    OBJECT_STORAGE_SECRET_KEY: 'integration-secret',
    COOKIE_SECURE: 'false',
  });
  const [
    { AppModule },
    { configureHttpApplication },
    { DatabaseService },
    { AnalyticsClientService },
    { OBJECT_STORAGE },
  ] = await Promise.all([
    import('../src/app.module'),
    import('../src/common/http-application'),
    import('../src/infrastructure/database.service'),
    import('../src/infrastructure/analytics-client.service'),
    import('../src/infrastructure/object-storage.port'),
  ]);
  profileMock = vi.fn().mockImplementation((_body: Buffer, filename: string) => profile(filename));
  const analytics = {
    ping: vi.fn().mockResolvedValue(undefined),
    inspect: vi.fn().mockImplementation(inspection),
    profile: profileMock,
    clean: vi
      .fn()
      .mockImplementation(
        (_body: Buffer, _filename: string, operations: unknown[], apply: boolean) => ({
          columns: ['name', 'value'],
          before_rows: [[' alpha ', '1']],
          after_rows: [['alpha', '1']],
          row_count: 1,
          output_csv: apply ? 'name,value\nalpha,1\n' : null,
          operations: operations.map((operation) => ({
            operation,
            affected_column: 'name',
            estimated_affected_rows: 1,
            affected_rows: 1,
          })),
        }),
      ),
    query: vi.fn().mockResolvedValue({
      columns: ['name', 'value'],
      rows: [['alpha', '1']],
      row_count: 1,
      truncated: false,
      duration_ms: 3,
      executed_sql: 'SELECT * FROM dataset',
    }),
    statistics: vi.fn().mockResolvedValue({
      input_columns: ['value'],
      row_count: 1,
      methodology: { reproducibility: 'Deterministic hidata-statistics-v1.' },
      columns: [],
      relationships: [],
    }),
    insights: vi.fn().mockResolvedValue({
      row_count: 1,
      inputs: { date_column: null, metric_columns: ['value'], category_column: null },
      insights: [
        {
          kind: 'CONCENTRATION',
          title: 'alpha contributes 100.0% of value',
          summary: 'Primary contributing category: alpha. Contribution: 100.0%.',
          rank_score: 100,
          rank_formula: 'transparent weighted rank',
          magnitude: 1,
          confidence: 1,
          business_relevance: 1,
          evidence: { contribution: 1, total: 1 },
          method: 'Category contribution divided by total.',
        },
      ],
      anomalies: [
        {
          kind: 'SPIKE',
          column: 'value',
          period: null,
          value: 10,
          expected: 1,
          z_score: 2.5,
          method: 'Absolute Z-score >= 2.',
          evidence: { mean: 1 },
        },
      ],
      forecasts: [],
      relationships: [],
      methodology: 'Deterministic hidata-insights-v1.',
    }),
  };
  const storage = {
    bucket: 'test-originals',
    ping: vi.fn().mockResolvedValue(undefined),
    putImmutable: vi.fn().mockImplementation(({ key, body }: { key: string; body: Buffer }) => {
      if (storedObjects.has(key)) throw new Error('overwrite attempted');
      storedObjects.set(key, Buffer.from(body));
      return Promise.resolve();
    }),
    deleteUncommitted: vi.fn().mockImplementation((key: string) => {
      storedObjects.delete(key);
      return Promise.resolve();
    }),
    get: vi.fn().mockImplementation((key: string) => {
      const body = storedObjects.get(key);
      if (!body) throw new Error('missing object');
      return Promise.resolve(Buffer.from(body));
    }),
  };
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AnalyticsClientService)
    .useValue(analytics)
    .overrideProvider(OBJECT_STORAGE)
    .useValue(storage)
    .compile();
  app = module.createNestApplication();
  configureHttpApplication(app);
  await app.init();
  database = app.get(DatabaseService);
  await clearDatabase();
  owner = request.agent(app.getHttpServer()) as unknown as SuperAgentTest;
  outsider = request.agent(app.getHttpServer()) as unknown as SuperAgentTest;

  const registration = await owner.post('/api/auth/register').send({
    name: 'Dataset Owner',
    email: 'dataset-owner@example.com',
    password: 'a secure dataset owner password',
  });
  workspaceId = registration.body.data.workspace.id as string;
  ownerId = registration.body.data.user.id as string;
  const project = await owner
    .post(`/api/workspaces/${workspaceId}/projects`)
    .send({ name: 'Ingestion Project' });
  projectId = project.body.data.id as string;

  const otherRegistration = await outsider.post('/api/auth/register').send({
    name: 'Dataset Outsider',
    email: 'dataset-outsider@example.com',
    password: 'a secure dataset outsider password',
  });
  outsiderId = otherRegistration.body.data.user.id as string;
});

afterAll(async () => {
  if (database) await clearDatabase();
  if (app) await app.close();
});

describe('secure dataset ingestion', () => {
  it('stores a validated original and returns extracted metadata', async () => {
    const bytes = Buffer.from('name,value\nalpha,1\n');
    const response = await owner
      .post(`/api/workspaces/${workspaceId}/projects/${projectId}/datasets`)
      .field('name', 'Trusted Revenue')
      .attach('file', bytes, { filename: 'revenue.csv', contentType: 'text/csv' });

    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({
      workspaceId,
      projectId,
      name: 'Trusted Revenue',
      status: 'READY',
    });
    expect(response.body.data.versions[0]).toMatchObject({
      kind: 'ORIGINAL',
      originalFilename: 'revenue.csv',
      sizeBytes: String(bytes.byteLength),
      rowCount: 1,
      columnCount: 2,
    });
    expect(response.body.data.profile).toMatchObject({
      status: 'READY',
      rowCount: 1,
      columnCount: 2,
      quality: { score: 100 },
    });
    expect(response.body.data.profile.columns).toHaveLength(2);
    datasetId = response.body.data.id as string;
    versionId = response.body.data.versions[0].id as string;

    const [stored] = [...storedObjects.entries()];
    expect(stored).toBeDefined();
    expect(stored?.[0]).not.toContain('revenue.csv');
    expect(stored?.[1]).toEqual(bytes);
  });

  it('lists and reads only project-scoped datasets', async () => {
    const list = await owner.get(`/api/workspaces/${workspaceId}/projects/${projectId}/datasets`);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);

    const detail = await owner.get(
      `/api/workspaces/${workspaceId}/projects/${projectId}/datasets/${datasetId}`,
    );
    expect(detail.status).toBe(200);
    expect(detail.body.data.id).toBe(datasetId);

    const hidden = await outsider.get(
      `/api/workspaces/${workspaceId}/projects/${projectId}/datasets/${datasetId}`,
    );
    expect(hidden.status).toBe(404);
    expect(hidden.body.error.code).toBe('WORKSPACE_NOT_FOUND');
  });

  it('rejects cross-tenant access across every protected collaboration surface', async () => {
    const base = `/api/workspaces/${workspaceId}/projects/${projectId}`;
    for (const path of [
      `/api/workspaces/${workspaceId}/projects`,
      `${base}/datasets/${datasetId}`,
      `${base}/datasets/${datasetId}/query/history`,
      `${base}/dashboards`,
      `${base}/reports`,
      `${base}/datasets/${datasetId}/ai/conversations`,
    ]) {
      const response = await outsider.get(path);
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('WORKSPACE_NOT_FOUND');
    }
    const settings = await outsider
      .patch(`/api/workspaces/${workspaceId}/settings`)
      .send({ name: 'Tenant takeover' });
    expect(settings.status).toBe(404);
    expect(settings.body.error.code).toBe('WORKSPACE_NOT_FOUND');
  });

  it('previews cleaning and creates a derived immutable version with lineage', async () => {
    const path = `/api/workspaces/${workspaceId}/projects/${projectId}/datasets/${datasetId}/cleaning`;
    const plan = {
      sourceVersionId: versionId,
      operations: [{ type: 'TRIM_WHITESPACE', column: 'name' }],
    };
    const preview = await owner.post(`${path}/preview`).send(plan);
    expect(preview.status).toBe(201);
    expect(preview.body.data).toMatchObject({ output_csv: null, row_count: 1 });

    const applied = await owner.post(`${path}/apply`).send(plan);
    expect(applied.status).toBe(201);
    expect(applied.body.data.versions).toHaveLength(2);
    expect(applied.body.data.versions[0]).toMatchObject({
      kind: 'CLEANED',
      versionNumber: 2,
      parentVersionId: versionId,
    });
    expect(applied.body.data.versions[0].cleaningOperations[0]).toMatchObject({
      operation: 'TRIM_WHITESPACE',
      affectedRows: 1,
    });
    expect(applied.body.data.versions[1]).toMatchObject({ kind: 'ORIGINAL', versionNumber: 1 });
  });

  it('allows viewers to read but not upload', async () => {
    await database.workspaceMember.create({
      data: { workspaceId, userId: outsiderId, role: 'VIEWER' },
    });
    const list = await outsider.get(
      `/api/workspaces/${workspaceId}/projects/${projectId}/datasets`,
    );
    expect(list.status).toBe(200);

    const upload = await outsider
      .post(`/api/workspaces/${workspaceId}/projects/${projectId}/datasets`)
      .attach('file', Buffer.from('a\n1\n'), { filename: 'viewer.csv', contentType: 'text/csv' });
    expect(upload.status).toBe(403);
    expect(upload.body.error.code).toBe('INSUFFICIENT_WORKSPACE_ROLE');
  });

  it('allows visual exploration but restricts advanced SQL and stores history', async () => {
    const path = `/api/workspaces/${workspaceId}/projects/${projectId}/datasets/${datasetId}/query`;
    const visual = await outsider.post(`${path}/visual`).send({
      datasetVersionId: versionId,
      visual: { select: ['name'], limit: 10 },
    });
    expect(visual.status).toBe(201);
    expect(visual.body.data).toMatchObject({ row_count: 1, duration_ms: 3 });

    const forbiddenSql = await outsider.post(`${path}/sql`).send({
      datasetVersionId: versionId,
      sql: 'SELECT * FROM dataset',
    });
    expect(forbiddenSql.status).toBe(403);

    const sql = await owner.post(`${path}/sql`).send({
      datasetVersionId: versionId,
      sql: 'SELECT * FROM dataset',
      rowLimit: 100,
    });
    expect(sql.status).toBe(201);
    const history = await owner.get(`${path}/history`);
    expect(history.status).toBe(200);
    expect(history.body.data).toHaveLength(2);
    expect(history.body.data.map((item: { mode: string }) => item.mode)).toEqual(['SQL', 'VISUAL']);
  });

  it('provides tenant-scoped statistics for an immutable dataset version', async () => {
    const path = `/api/workspaces/${workspaceId}/projects/${projectId}/datasets/${datasetId}/statistics`;
    const response = await outsider.post(path).send({
      datasetVersionId: versionId,
      columns: ['value'],
    });
    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({
      datasetVersionId: versionId,
      input_columns: ['value'],
      engineVersion: 'hidata-statistics-v1',
    });
  });

  it('persists dashboard configuration and renders widgets through the query layer', async () => {
    const dashboards = `/api/workspaces/${workspaceId}/projects/${projectId}/dashboards`;
    const created = await owner.post(dashboards).send({ name: 'Executive overview' });
    expect(created.status).toBe(201);
    const dashboardId = created.body.data.id as string;
    const widget = await owner.post(`${dashboards}/${dashboardId}/widgets`).send({
      datasetId,
      datasetVersionId: versionId,
      type: 'BAR',
      title: 'Values by name',
      configuration: {
        dimensions: ['name'],
        metrics: [{ column: 'value', aggregation: 'SUM', label: 'Total' }],
        filters: [],
        sorting: [{ column: 'name', direction: 'ASC' }],
        labels: { showLegend: true },
        limit: 100,
      },
    });
    expect(widget.status).toBe(201);
    expect(widget.body.data).not.toHaveProperty('result');
    const widgetId = widget.body.data.id as string;
    const rendered = await outsider
      .post(`${dashboards}/${dashboardId}/widgets/${widgetId}/render`)
      .send({ filters: [] });
    expect(rendered.status).toBe(201);
    expect(rendered.body.data.result).toMatchObject({ row_count: 1 });
    const layout = await owner.patch(`${dashboards}/${dashboardId}/layout`).send({
      widgets: [{ id: widgetId, position: 0, x: 0, y: 0, width: 12, height: 5 }],
    });
    expect(layout.status).toBe(200);
    expect(layout.body.data.widgets[0]).toMatchObject({ width: 12, height: 5 });
    const listed = await outsider.get(dashboards);
    expect(listed.status).toBe(200);
    expect(listed.body.data[0]._count.widgets).toBe(1);
  });

  it('grounds conversational analysis in executed tools and can add its chart to a dashboard', async () => {
    const path = `/api/workspaces/${workspaceId}/projects/${projectId}/datasets/${datasetId}/ai`;
    const answer = await owner.post(`${path}/ask`).send({
      datasetVersionId: versionId,
      question: 'Compare value by name',
    });
    expect(answer.status).toBe(201);
    expect(answer.body.data).toMatchObject({
      clarificationRequired: false,
      dataset: { id: datasetId, versionId },
      method: { tool: 'run_safe_query' },
    });
    expect(answer.body.data.supportingNumbers.rows).toEqual([['alpha', '1']]);

    const ambiguous = await owner.post(`${path}/ask`).send({
      datasetVersionId: versionId,
      question: 'Compare things',
    });
    expect(ambiguous.status).toBe(201);
    expect(ambiguous.body.data.clarificationRequired).toBe(true);

    const dashboard = await owner
      .post(`/api/workspaces/${workspaceId}/projects/${projectId}/dashboards`)
      .send({ name: 'AI findings' });
    const added = await owner
      .post(`${path}/messages/${answer.body.data.messageId}/add-to-dashboard`)
      .send({ dashboardId: dashboard.body.data.id });
    expect(added.status).toBe(201);
    expect(added.body.data).toMatchObject({ datasetId, datasetVersionId: versionId, type: 'BAR' });
    const usage = await database.aiUsageLog.findMany({ where: { workspaceId, userId: ownerId } });
    expect(usage).toHaveLength(3);
    expect(usage.every((item) => item.provider === 'local-structured')).toBe(true);
  });

  it('persists ranked insights and anomalies for the authorized immutable version', async () => {
    const path = `/api/workspaces/${workspaceId}/projects/${projectId}/datasets/${datasetId}/insights`;
    const generated = await owner.post(`${path}/generate`).send({ datasetVersionId: versionId });
    expect(generated.status).toBe(201);
    expect(generated.body.data).toMatchObject({
      datasetVersionId: versionId,
      status: 'COMPLETED',
      methodology: 'Deterministic hidata-insights-v1.',
    });
    expect(generated.body.data.insights[0]).toMatchObject({
      rankScore: 100,
      confidence: 1,
      evidence: { contribution: 1, total: 1 },
    });
    expect(generated.body.data.anomalies[0]).toMatchObject({ kind: 'SPIKE', score: 2.5 });
    const listed = await owner.get(path);
    expect(listed.status).toBe(200);
    expect(listed.body.data[0].datasetVersion.checksumSha256).toMatch(/^[0-9a-f]{64}$/);
    const visible = await outsider.get(path);
    expect(visible.status).toBe(200);
    const forbidden = await outsider.post(`${path}/generate`).send({ datasetVersionId: versionId });
    expect(forbidden.status).toBe(403);
  });

  it('queues report generation and stores downloadable artifacts outside the request', async () => {
    const path = `/api/workspaces/${workspaceId}/projects/${projectId}/reports`;
    const queued = await owner.post(path).send({
      datasetId,
      datasetVersionId: versionId,
      title: 'Executive evidence report',
      context: 'Quarterly review',
      formats: ['PDF', 'CSV', 'XLSX'],
    });
    expect(queued.status).toBe(201);
    expect(['QUEUED', 'RUNNING']).toContain(queued.body.data.job.status);
    let report = queued.body.data;
    for (let attempt = 0; attempt < 50 && report.job.status !== 'COMPLETED'; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      report = (await owner.get(`${path}/${report.id}`)).body.data;
    }
    expect(report.job).toMatchObject({ status: 'COMPLETED', progress: 100 });
    expect(report.artifacts.map((item: { format: string }) => item.format).sort()).toEqual([
      'CSV',
      'PDF',
      'XLSX',
    ]);
    expect(report.datasetVersion.checksumSha256).toMatch(/^[0-9a-f]{64}$/);
    const artifact = report.artifacts.find((item: { format: string }) => item.format === 'PDF');
    const download = await owner.get(`${path}/${report.id}/artifacts/${artifact.id}/download`);
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toContain('application/pdf');
    expect(download.headers['content-disposition']).toContain('attachment');
    const viewerCreate = await outsider.post(path).send({
      datasetId,
      datasetVersionId: versionId,
      title: 'Forbidden report',
      formats: ['PDF'],
    });
    expect(viewerCreate.status).toBe(403);
  });

  it('rejects invalid and spoofed uploads before object storage', async () => {
    const before = storedObjects.size;
    const unsupported = await owner
      .post(`/api/workspaces/${workspaceId}/projects/${projectId}/datasets`)
      .attach('file', Buffer.from('payload'), {
        filename: 'payload.exe',
        contentType: 'text/plain',
      });
    const empty = await owner
      .post(`/api/workspaces/${workspaceId}/projects/${projectId}/datasets`)
      .attach('file', Buffer.alloc(0), { filename: 'empty.csv', contentType: 'text/csv' });

    expect(unsupported.status).toBe(415);
    expect(unsupported.body.error.code).toBe('UNSUPPORTED_FILE_EXTENSION');
    expect(empty.status).toBe(422);
    expect(empty.body.error.code).toBe('EMPTY_FILE');
    expect(storedObjects.size).toBe(before);
  });

  it('retains the immutable original and records a failed profile when analytics fails', async () => {
    const before = storedObjects.size;
    profileMock.mockRejectedValueOnce(new Error('private analytics detail'));
    const response = await owner
      .post(`/api/workspaces/${workspaceId}/projects/${projectId}/datasets`)
      .attach('file', Buffer.from('name,value\nalpha,1\n'), {
        filename: 'profile-failure.csv',
        contentType: 'text/csv',
      });

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('DATASET_INGESTION_FAILED');
    expect(storedObjects.size).toBe(before + 1);
    const failed = await database.dataset.findFirstOrThrow({
      where: { workspaceId, projectId, name: 'profile-failure' },
      include: { versions: true, profiles: true },
    });
    expect(failed.status).toBe('FAILED');
    expect(failed.versions).toHaveLength(1);
    expect(failed.profiles[0]).toMatchObject({
      status: 'FAILED',
      errorCode: 'DATASET_PROFILING_FAILED',
      errorMessage: 'The dataset could not be profiled.',
    });
  });

  it('enforces original artifact identity immutability in PostgreSQL', async () => {
    await expect(
      database.datasetVersion.update({
        where: { id: versionId },
        data: { storageKey: 'mutated/object.csv' },
      }),
    ).rejects.toThrow();
    const unchanged = await database.datasetVersion.findUniqueOrThrow({ where: { id: versionId } });
    expect(unchanged.storageKey).not.toBe('mutated/object.csv');
    expect(unchanged.createdById).toBe(ownerId);
  });
});
