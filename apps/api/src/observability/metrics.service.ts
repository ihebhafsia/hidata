import { Injectable } from '@nestjs/common';

interface Histogram {
  count: number;
  sum: number;
  buckets: number[];
}

const LATENCY_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

@Injectable()
export class MetricsService {
  private readonly requests = new Map<string, number>();
  private readonly latency = new Map<string, Histogram>();
  private readonly operations = new Map<string, Histogram>();
  private readonly failures = new Map<string, number>();

  public observeRequest(method: string, route: string, status: number, seconds: number): void {
    const labels = `method="${this.safe(method)}",route="${this.safe(route)}",status="${status}"`;
    this.requests.set(labels, (this.requests.get(labels) ?? 0) + 1);
    const histogram = this.latency.get(labels) ?? {
      count: 0,
      sum: 0,
      buckets: LATENCY_BUCKETS.map(() => 0),
    };
    histogram.count += 1;
    histogram.sum += seconds;
    LATENCY_BUCKETS.forEach((boundary, index) => {
      if (seconds <= boundary) histogram.buckets[index]! += 1;
    });
    this.latency.set(labels, histogram);
  }

  public render(): string {
    const lines = [
      '# HELP hidata_http_requests_total Total HTTP requests.',
      '# TYPE hidata_http_requests_total counter',
    ];
    for (const [labels, value] of this.requests) {
      lines.push(`hidata_http_requests_total{${labels}} ${value}`);
    }
    lines.push(
      '# HELP hidata_http_request_duration_seconds HTTP request latency.',
      '# TYPE hidata_http_request_duration_seconds histogram',
    );
    for (const [labels, histogram] of this.latency) {
      LATENCY_BUCKETS.forEach((boundary, index) =>
        lines.push(
          `hidata_http_request_duration_seconds_bucket{${labels},le="${boundary}"} ${histogram.buckets[index]}`,
        ),
      );
      lines.push(
        `hidata_http_request_duration_seconds_bucket{${labels},le="+Inf"} ${histogram.count}`,
        `hidata_http_request_duration_seconds_sum{${labels}} ${histogram.sum}`,
        `hidata_http_request_duration_seconds_count{${labels}} ${histogram.count}`,
      );
    }
    lines.push(
      '# HELP hidata_operation_duration_seconds Duration of queries, jobs, and AI operations.',
      '# TYPE hidata_operation_duration_seconds histogram',
    );
    for (const [operation, histogram] of this.operations) {
      LATENCY_BUCKETS.forEach((boundary, index) =>
        lines.push(
          `hidata_operation_duration_seconds_bucket{operation="${operation}",le="${boundary}"} ${histogram.buckets[index]}`,
        ),
      );
      lines.push(
        `hidata_operation_duration_seconds_bucket{operation="${operation}",le="+Inf"} ${histogram.count}`,
        `hidata_operation_duration_seconds_sum{operation="${operation}"} ${histogram.sum}`,
        `hidata_operation_duration_seconds_count{operation="${operation}"} ${histogram.count}`,
      );
    }
    lines.push('# HELP hidata_operation_failures_total Failed background or provider operations.', '# TYPE hidata_operation_failures_total counter');
    for (const [operation, value] of this.failures) {
      lines.push(`hidata_operation_failures_total{operation="${operation}"} ${value}`);
    }
    const memory = process.memoryUsage();
    lines.push(
      '# HELP process_resident_memory_bytes Resident memory size.',
      '# TYPE process_resident_memory_bytes gauge',
      `process_resident_memory_bytes ${memory.rss}`,
      '# HELP process_heap_used_bytes Node.js heap in use.',
      '# TYPE process_heap_used_bytes gauge',
      `process_heap_used_bytes ${memory.heapUsed}`,
    );
    return `${lines.join('\n')}\n`;
  }

  public observeOperation(operationInput: string, seconds: number, failed = false): void {
    const operation = this.safe(operationInput);
    const histogram = this.operations.get(operation) ?? {
      count: 0,
      sum: 0,
      buckets: LATENCY_BUCKETS.map(() => 0),
    };
    histogram.count += 1;
    histogram.sum += seconds;
    LATENCY_BUCKETS.forEach((boundary, index) => {
      if (seconds <= boundary) histogram.buckets[index]! += 1;
    });
    this.operations.set(operation, histogram);
    if (failed) this.failures.set(operation, (this.failures.get(operation) ?? 0) + 1);
  }

  private safe(value: string): string {
    return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"').slice(0, 160);
  }
}
