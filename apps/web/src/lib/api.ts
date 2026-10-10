import type { ApiErrorResponse, ApiResponse } from '@hidata/types';

const apiBaseUrl = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api').replace(
  /\/$/,
  '',
);

interface ApiRequestInit extends RequestInit {
  retryAuth?: boolean;
}

interface ErrorShape {
  code?: unknown;
  message?: unknown;
  request_id?: unknown;
  details?: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;
  readonly details: Record<string, unknown> | null;

  constructor(
    message: string,
    options: {
      status: number;
      code?: string;
      requestId?: string | null;
      details?: Record<string, unknown> | null;
    },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status;
    this.code = options.code ?? 'REQUEST_FAILED';
    this.requestId = options.requestId ?? null;
    this.details = options.details ?? null;
  }
}

function apiUrl(path: string): string {
  return `${apiBaseUrl}${path.startsWith('/') ? path : `/${path}`}`;
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function toRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function createApiError(status: number, payload: unknown): ApiError {
  const record = toRecord(payload);
  const nestedError = toRecord(record?.error) as ErrorShape | null;
  const rootError = record as ErrorShape | null;
  const source = nestedError ?? rootError;
  const message =
    typeof source?.message === 'string' ? source.message : 'The request could not be completed.';
  const details = toRecord(source?.details);

  return new ApiError(message, {
    status,
    code: typeof source?.code === 'string' ? source.code : `HTTP_${status}`,
    requestId: typeof source?.request_id === 'string' ? source.request_id : null,
    details,
  });
}

async function refreshSession(): Promise<boolean> {
  try {
    const response = await fetch(apiUrl('/auth/refresh'), {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });

    return response.ok;
  } catch {
    return false;
  }
}

export async function apiRequest<TData>(
  path: string,
  { retryAuth = true, ...init }: ApiRequestInit = {},
): Promise<TData> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const execute = () =>
    fetch(apiUrl(path), {
      ...init,
      credentials: 'include',
      cache: 'no-store',
      headers,
    });

  let response: Response;
  try {
    response = await execute();
  } catch {
    throw new ApiError('Unable to reach HiData. Check your connection and try again.', {
      status: 0,
      code: 'NETWORK_ERROR',
    });
  }

  if (response.status === 401 && retryAuth && (await refreshSession())) {
    try {
      response = await execute();
    } catch {
      throw new ApiError('Unable to reach HiData. Check your connection and try again.', {
        status: 0,
        code: 'NETWORK_ERROR',
      });
    }
  }

  const payload = await readJson(response);
  if (!response.ok) throw createApiError(response.status, payload as ApiErrorResponse);

  const record = toRecord(payload);
  if (record && 'data' in record) return (record as unknown as ApiResponse<TData>).data;
  return payload as TData;
}

function parseJsonText(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function unwrapPayload<TData>(payload: unknown): TData {
  const record = toRecord(payload);
  if (record && 'data' in record) return (record as unknown as ApiResponse<TData>).data;
  return payload as TData;
}

interface UploadFormDataOptions {
  signal?: AbortSignal;
  onProgress?: (percentage: number) => void;
}

/** Uploads multipart data with browser-native byte progress and cookie credentials. */
export function uploadFormData<TData>(
  path: string,
  body: FormData,
  { signal, onProgress }: UploadFormDataOptions = {},
): Promise<TData> {
  return new Promise<TData>((resolve, reject) => {
    const request = new XMLHttpRequest();
    let settled = false;

    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', handleAbort);
      callback();
    };

    const handleAbort = () => {
      request.abort();
      finish(() => reject(new DOMException('Upload canceled.', 'AbortError')));
    };

    if (signal?.aborted) {
      handleAbort();
      return;
    }

    request.open('POST', apiUrl(path));
    request.withCredentials = true;
    request.setRequestHeader('Accept', 'application/json');

    request.upload.addEventListener('progress', (event) => {
      if (!event.lengthComputable || event.total === 0) return;
      onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)));
    });

    request.addEventListener('load', () => {
      const payload = parseJsonText(request.responseText);
      if (request.status >= 200 && request.status < 300) {
        finish(() => resolve(unwrapPayload<TData>(payload)));
        return;
      }
      finish(() => reject(createApiError(request.status, payload)));
    });
    request.addEventListener('error', () => {
      finish(() =>
        reject(
          new ApiError('Unable to reach HiData. Check your connection and try again.', {
            status: 0,
            code: 'NETWORK_ERROR',
          }),
        ),
      );
    });
    request.addEventListener('abort', () => {
      finish(() => reject(new DOMException('Upload canceled.', 'AbortError')));
    });

    signal?.addEventListener('abort', handleAbort, { once: true });
    request.send(body);
  });
}

export function getErrorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
}
