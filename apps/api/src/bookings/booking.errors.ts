import { HttpException, HttpStatus } from '@nestjs/common';
import type { BookingErrorCode } from '@ticketing/contracts';

export class BookingError extends HttpException {
  constructor(status: HttpStatus, code: BookingErrorCode, message: string) {
    super({ statusCode: status, code, message }, status);
  }
}
