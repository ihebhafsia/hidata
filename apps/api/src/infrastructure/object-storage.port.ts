export const OBJECT_STORAGE = Symbol('OBJECT_STORAGE');

export interface ImmutableObjectInput {
  key: string;
  body: Buffer;
  contentType: string;
  checksumSha256: string;
}

export interface ObjectStoragePort {
  readonly bucket: string;
  ping(): Promise<void>;
  putImmutable(input: ImmutableObjectInput): Promise<void>;
  get(key: string): Promise<Buffer>;
  deleteUncommitted(key: string): Promise<void>;
}
