import { HttpException, type HttpStatus } from '@nestjs/common';

export class ApiHttpException extends HttpException {
  public constructor(
    status: HttpStatus,
    code: string,
    message: string,
    details: Record<string, unknown> | null = null,
  ) {
    super({ code, message, details }, status);
  }
}
