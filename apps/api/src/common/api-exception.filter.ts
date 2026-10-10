import { Catch, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import type { ApiErrorResponse } from '@hidata/types';

import { getRequestId, type RequestWithId } from './request-id';

interface NestErrorBody {
  code?: string;
  details?: Record<string, unknown> | null;
  error?: string;
  message?: string | string[];
  statusCode?: number;
}

function isNestErrorBody(value: unknown): value is NestErrorBody {
  return typeof value === 'object' && value !== null;
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  public catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<RequestWithId>();
    const response = context.getResponse<Response>();
    const isHttpException = exception instanceof HttpException;
    const status = isHttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const exceptionResponse = isHttpException ? exception.getResponse() : undefined;
    const normalized = isNestErrorBody(exceptionResponse) ? exceptionResponse : undefined;
    const validationMessages = Array.isArray(normalized?.message) ? normalized.message : undefined;
    const multerCode =
      typeof exception === 'object' &&
      exception !== null &&
      'code' in exception &&
      typeof exception.code === 'string'
        ? exception.code
        : null;
    const isFileTooLarge =
      multerCode === 'LIMIT_FILE_SIZE' ||
      (status === HttpStatus.PAYLOAD_TOO_LARGE && normalized?.message === 'File too large');

    if (!isHttpException) {
      const error = exception instanceof Error ? exception : new Error('Unknown error');
      this.logger.error(
        `Unhandled request failure for ${request.method} ${request.originalUrl}`,
        error.stack,
      );
    }

    const body: ApiErrorResponse = {
      error: {
        code: isFileTooLarge
          ? 'FILE_TOO_LARGE'
          : validationMessages
            ? 'VALIDATION_ERROR'
            : (normalized?.code ?? `HTTP_${status}`),
        message: isFileTooLarge
          ? 'The file exceeds the configured upload limit.'
          : status === HttpStatus.INTERNAL_SERVER_ERROR
            ? 'An unexpected error occurred'
            : validationMessages
              ? 'Request validation failed'
              : typeof normalized?.message === 'string'
                ? normalized.message
                : typeof exceptionResponse === 'string'
                  ? exceptionResponse
                  : (HttpStatus[status] ?? 'Request failed'),
        request_id: getRequestId(request),
        details: validationMessages
          ? { issues: validationMessages }
          : (normalized?.details ?? null),
      },
    };

    response.status(status).json(body);
  }
}
