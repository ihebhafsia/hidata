import { Inject, Injectable, Optional, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker, type Job as BullJob } from 'bullmq';

import type { ApiEnvironment } from '../config/environment';
import { MetricsService } from '../observability/metrics.service';

export interface ReportJobPayload {
  reportId: string;
}
type Handler = (
  payload: ReportJobPayload,
  progress: (value: number) => Promise<void>,
) => Promise<void>;

@Injectable()
export class JobQueueService implements OnModuleDestroy {
  private readonly queue: Queue<ReportJobPayload>;
  private worker?: Worker<ReportJobPayload>;
  private readonly queueName: string;
  private readonly connection: { host: string; port: number; username?: string; password?: string };

  public constructor(
    @Inject(ConfigService) config: ConfigService<ApiEnvironment, true>,
    @Optional() @Inject(MetricsService) private readonly metrics?: MetricsService,
  ) {
    const url = new URL(config.get('REDIS_URL', { infer: true }));
    this.connection = {
      host: url.hostname,
      port: Number(url.port || 6379),
      ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
      ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    };
    this.queueName = `hidata-jobs-${config.get('NODE_ENV', { infer: true })}`;
    this.queue = new Queue(this.queueName, { connection: this.connection });
  }

  public register(handler: Handler): void {
    if (this.worker) return;
    this.worker = new Worker(
      this.queueName,
      async (job: BullJob<ReportJobPayload>) => {
        const started = process.hrtime.bigint();
        try {
          await handler(job.data, async (value) => job.updateProgress(value));
          this.metrics?.observeOperation(
            'background_job',
            Number(process.hrtime.bigint() - started) / 1_000_000_000,
          );
        } catch (error) {
          this.metrics?.observeOperation(
            'background_job',
            Number(process.hrtime.bigint() - started) / 1_000_000_000,
            true,
          );
          throw error;
        }
      },
      { connection: this.connection, concurrency: 2 },
    );
  }

  public async enqueue(jobId: string, payload: ReportJobPayload): Promise<void> {
    const existing = await this.queue.getJob(jobId);
    if (existing && ['completed', 'failed'].includes(await existing.getState()))
      await existing.remove();
    await this.queue.add('EXECUTIVE_REPORT', payload, {
      jobId,
      attempts: 3,
      backoff: { type: 'exponential', delay: 1_000 },
      removeOnComplete: 100,
      removeOnFail: 100,
    });
  }

  public async cancel(jobId: string): Promise<boolean> {
    const job = await this.queue.getJob(jobId);
    if (!job) return false;
    const state = await job.getState();
    if (state === 'waiting' || state === 'delayed') {
      await job.remove();
      return true;
    }
    return false;
  }

  public async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue.close();
  }
}
