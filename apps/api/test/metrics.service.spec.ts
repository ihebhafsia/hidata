import { describe, expect, it } from 'vitest';

import { MetricsService } from '../src/observability/metrics.service';

describe('MetricsService', () => {
  it('renders request, operation, failure, and process metrics', () => {
    const service = new MetricsService();
    service.observeRequest('GET', '/api/health', 200, 0.02);
    service.observeOperation('background_job', 0.5, true);
    const output = service.render();
    expect(output).toContain('hidata_http_requests_total');
    expect(output).toContain('hidata_operation_duration_seconds_count');
    expect(output).toContain('hidata_operation_failures_total{operation="background_job"} 1');
    expect(output).toContain('process_resident_memory_bytes');
  });
});
