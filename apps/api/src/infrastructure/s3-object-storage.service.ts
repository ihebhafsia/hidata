import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

import type { ApiEnvironment } from '../config/environment';
import type { ImmutableObjectInput, ObjectStoragePort } from './object-storage.port';

@Injectable()
export class S3ObjectStorageService implements ObjectStoragePort, OnModuleDestroy {
  public readonly bucket: string;
  private readonly client: S3Client;

  public constructor(
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnvironment, true>,
  ) {
    this.bucket = config.get('OBJECT_STORAGE_BUCKET', { infer: true });
    this.client = new S3Client({
      endpoint: config.get('OBJECT_STORAGE_ENDPOINT', { infer: true }),
      region: config.get('OBJECT_STORAGE_REGION', { infer: true }),
      forcePathStyle: config.get('OBJECT_STORAGE_FORCE_PATH_STYLE', { infer: true }),
      credentials: {
        accessKeyId: config.get('OBJECT_STORAGE_ACCESS_KEY', { infer: true }),
        secretAccessKey: config.get('OBJECT_STORAGE_SECRET_KEY', { infer: true }),
      },
    });
  }

  public async ping(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch (error) {
      if (
        !this.config.get('OBJECT_STORAGE_AUTO_CREATE_BUCKET', { infer: true }) ||
        !this.isMissingBucket(error)
      ) {
        throw error;
      }
      await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    }
  }

  public async putImmutable(input: ImmutableObjectInput): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: input.key,
        Body: input.body,
        ContentLength: input.body.byteLength,
        ContentType: input.contentType,
        ContentDisposition: 'attachment',
        IfNoneMatch: '*',
        Metadata: { 'sha256-checksum': input.checksumSha256 },
      }),
    );
  }

  public async get(key: string): Promise<Buffer> {
    const response = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    if (!response.Body) throw new Error('Object body is missing');
    return Buffer.from(await response.Body.transformToByteArray());
  }

  public async deleteUncommitted(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  public onModuleDestroy(): void {
    this.client.destroy();
  }

  private isMissingBucket(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) return false;
    const status =
      '$metadata' in error &&
      typeof error.$metadata === 'object' &&
      error.$metadata !== null &&
      'httpStatusCode' in error.$metadata
        ? error.$metadata.httpStatusCode
        : undefined;
    const name = 'name' in error ? error.name : undefined;
    return status === 404 || name === 'NotFound' || name === 'NoSuchBucket';
  }
}
