import { HttpStatus } from '@nestjs/common';

import { ApiHttpException } from '../common/api-http-exception';

export type SupportedFileExtension = '.csv' | '.xlsx';

export interface ValidatedUpload {
  originalFilename: string;
  extension: SupportedFileExtension;
  datasetName: string;
}

const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const FORBIDDEN_FILENAME_CHARACTERS = /[<>:"/\\|?*]/u;
const MEDIA_TYPES: Record<SupportedFileExtension, ReadonlySet<string>> = {
  '.csv': new Set([
    'application/csv',
    'application/octet-stream',
    'application/vnd.ms-excel',
    'text/csv',
    'text/plain',
  ]),
  '.xlsx': new Set([
    'application/octet-stream',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ]),
};

export function validateUpload(
  file: Express.Multer.File | undefined,
  requestedName: string | undefined,
  maximumBytes: number,
): ValidatedUpload {
  if (!file) {
    throw new ApiHttpException(
      HttpStatus.BAD_REQUEST,
      'FILE_REQUIRED',
      'A CSV or XLSX file is required.',
    );
  }
  if (file.size === 0 || file.buffer.byteLength === 0) {
    throw new ApiHttpException(HttpStatus.UNPROCESSABLE_ENTITY, 'EMPTY_FILE', 'The file is empty.');
  }
  if (file.size > maximumBytes || file.buffer.byteLength > maximumBytes) {
    throw new ApiHttpException(
      HttpStatus.PAYLOAD_TOO_LARGE,
      'FILE_TOO_LARGE',
      'The file exceeds the configured upload limit.',
    );
  }

  const filename = file.originalname.normalize('NFC');
  if (
    !filename ||
    filename !== filename.trim() ||
    filename.startsWith('.') ||
    filename.endsWith('.') ||
    Buffer.byteLength(filename, 'utf8') > 255 ||
    hasControlOrBidiCharacter(filename) ||
    FORBIDDEN_FILENAME_CHARACTERS.test(filename) ||
    WINDOWS_RESERVED_NAME.test(filename)
  ) {
    throw new ApiHttpException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'UNSAFE_FILENAME',
      'The filename is not safe for upload.',
    );
  }

  const dotIndex = filename.lastIndexOf('.');
  const extension = filename.slice(dotIndex).toLowerCase();
  if (extension !== '.csv' && extension !== '.xlsx') {
    throw new ApiHttpException(
      HttpStatus.UNSUPPORTED_MEDIA_TYPE,
      'UNSUPPORTED_FILE_EXTENSION',
      'Only CSV and XLSX files are supported.',
    );
  }

  const declaredMediaType = file.mimetype.toLowerCase().split(';', 1)[0]?.trim() ?? '';
  if (!MEDIA_TYPES[extension].has(declaredMediaType)) {
    throw new ApiHttpException(
      HttpStatus.UNSUPPORTED_MEDIA_TYPE,
      'FILE_MEDIA_TYPE_MISMATCH',
      'The declared media type does not match the supported file type.',
    );
  }

  const fallbackName = filename.slice(0, dotIndex).trim().slice(0, 160);
  const datasetName = requestedName?.trim() || fallbackName;
  if (!datasetName) {
    throw new ApiHttpException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'INVALID_DATASET_NAME',
      'A dataset name is required.',
    );
  }
  return { originalFilename: filename, extension, datasetName };
}

function hasControlOrBidiCharacter(value: string): boolean {
  return [...value].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return (
      codePoint <= 31 ||
      (codePoint >= 127 && codePoint <= 159) ||
      (codePoint >= 0x202a && codePoint <= 0x202e) ||
      (codePoint >= 0x2066 && codePoint <= 0x2069)
    );
  });
}
