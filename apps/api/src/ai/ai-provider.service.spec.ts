import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';

import type { ApiEnvironment } from '../config/environment';
import { AiProviderService } from './ai-provider.service';

const schema = {
  name: 'Sales',
  versionId: 'version',
  checksum: 'abc',
  rowCount: 4,
  columns: [
    { name: 'region', type: 'STRING', minimum: null, maximum: null },
    { name: 'revenue', type: 'NUMBER', minimum: 10, maximum: 40 },
    { name: 'date', type: 'DATE', minimum: '2025-01-01', maximum: '2025-12-31' },
  ],
};

describe('AI provider structured local planner', () => {
  const provider = new AiProviderService(
    new ConfigService<ApiEnvironment>({ AI_PROVIDER: 'local' }) as unknown as ConfigService<
      ApiEnvironment,
      true
    >,
  );

  it('creates a constrained version-independent plan without dataset values', async () => {
    const result = await provider.plan(
      'Compare revenue across region during the last six months',
      schema,
    );
    expect(result.value.status).toBe('READY');
    expect(result.value.visual_query).toMatchObject({
      group_by: ['region'],
      aggregations: [{ column: 'revenue', aggregation: 'SUM' }],
      filters: [{ column: 'date', operator: 'BETWEEN', second_value: '2025-12-31' }],
    });
  });

  it('requests clarification when measure and grouping are ambiguous', async () => {
    const result = await provider.plan('Compare things', schema);
    expect(result.value.status).toBe('CLARIFICATION');
    expect(result.value.clarification).toContain('measure');
  });
});
