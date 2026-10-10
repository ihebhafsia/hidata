import { describe, expect, it } from 'vitest';

import { ApiHttpException } from '../src/common/api-http-exception';
import { validateUpload } from '../src/datasets/upload-validation';

function file(overrides: Partial<Express.Multer.File> = {}): Express.Multer.File {
  const buffer = overrides.buffer ?? Buffer.from('name,value\nalpha,1\n');
  return {
    fieldname: 'file',
    originalname: 'report.csv',
    encoding: '7bit',
    mimetype: 'text/csv',
    size: buffer.byteLength,
    buffer,
    stream: undefined as never,
    destination: '',
    filename: '',
    path: '',
    ...overrides,
  };
}

function code(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    if (error instanceof ApiHttpException) {
      return (error.getResponse() as { code: string }).code;
    }
    throw error;
  }
  throw new Error('Expected validation to fail');
}

describe('dataset upload boundary validation', () => {
  it('accepts a bounded CSV and derives its display name', () => {
    expect(validateUpload(file(), undefined, 1_024)).toEqual({
      originalFilename: 'report.csv',
      extension: '.csv',
      datasetName: 'report',
    });
  });

  it('rejects missing, empty, and oversized files', () => {
    expect(code(() => validateUpload(undefined, undefined, 10))).toBe('FILE_REQUIRED');
    expect(
      code(() => validateUpload(file({ buffer: Buffer.alloc(0), size: 0 }), undefined, 10)),
    ).toBe('EMPTY_FILE');
    expect(code(() => validateUpload(file(), undefined, 2))).toBe('FILE_TOO_LARGE');
  });

  it.each(['../escape.csv', '..\\escape.csv', '.hidden.csv', 'CON.csv', 'bad\u202ename.csv'])(
    'rejects unsafe filename %s',
    (originalname) => {
      expect(code(() => validateUpload(file({ originalname }), undefined, 1_024))).toBe(
        'UNSAFE_FILENAME',
      );
    },
  );

  it('rejects unsupported extensions and mismatched media claims', () => {
    expect(code(() => validateUpload(file({ originalname: 'report.exe' }), undefined, 1_024))).toBe(
      'UNSUPPORTED_FILE_EXTENSION',
    );
    expect(code(() => validateUpload(file({ mimetype: 'image/png' }), undefined, 1_024))).toBe(
      'FILE_MEDIA_TYPE_MISMATCH',
    );
  });
});
