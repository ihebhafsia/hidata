import { createHash } from 'node:crypto';

import { GetObjectCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';

const bucket = process.env.OBJECT_STORAGE_BUCKET ?? 'hidata-originals';
const client = new S3Client({
  endpoint: process.env.OBJECT_STORAGE_ENDPOINT ?? 'http://localhost:9000',
  region: process.env.OBJECT_STORAGE_REGION ?? 'us-east-1',
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.OBJECT_STORAGE_ACCESS_KEY ?? 'hidata_local_access',
    secretAccessKey: process.env.OBJECT_STORAGE_SECRET_KEY ?? 'hidata_local_secret_change_me',
  },
});

try {
  const listing = await client.send(new ListObjectsV2Command({ Bucket: bucket }));
  const objects = listing.Contents ?? [];
  if (objects.length < 2)
    throw new Error(`Expected at least two originals, found ${objects.length}`);

  const verified = [];
  for (const object of objects) {
    if (!object.Key) throw new Error('Object listing contained an empty key');
    const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: object.Key }));
    if (!result.Body) throw new Error(`Object ${object.Key} had no body`);
    const body = await result.Body.transformToByteArray();
    const checksum = createHash('sha256').update(body).digest('hex');
    const storedChecksum = result.Metadata?.['sha256-checksum'];
    if (storedChecksum !== checksum) throw new Error(`Checksum mismatch for ${object.Key}`);
    verified.push({ key: object.Key, sizeBytes: body.byteLength, checksumSha256: checksum });
  }
  process.stdout.write(
    `${JSON.stringify({ bucket, objectCount: objects.length, verified }, null, 2)}\n`,
  );
} finally {
  client.destroy();
}
