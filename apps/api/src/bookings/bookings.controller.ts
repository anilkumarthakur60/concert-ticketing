import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import type { Booking } from '@ticketing/contracts';
import { isUUID } from 'class-validator';
import type { Response } from 'express';
import { BookingError } from './booking.errors';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './create-booking.dto';
import { UserId } from './user-id.decorator';

@Controller('bookings')
@ApiHeader({ name: 'X-User-Id', required: true, example: 'maya' })
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Post()
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'A new UUID per order' })
  async create(
    @UserId() userId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: CreateBookingDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<Booking> {
    if (!isUUID(idempotencyKey)) {
      throw new BadRequestException('An Idempotency-Key header containing a UUID is required');
    }
    const { booking, replayed } = await this.bookings.create(userId, idempotencyKey!, body);

    switch (booking.status) {
      case 'confirmed':
        response.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
        return booking;
      case 'pending':
        response.status(HttpStatus.ACCEPTED);
        return booking;
      case 'failed':
        throw new BookingError(
          HttpStatus.PAYMENT_REQUIRED,
          'PAYMENT_FAILED',
          'Payment failed. Your tickets were released and you were not charged.',
        );
      case 'expired':
        throw new BookingError(
          HttpStatus.CONFLICT,
          'BOOKING_EXPIRED',
          'Payment took too long, so your tickets were released. Any charge is refunded.',
        );
    }
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@UserId() userId: string): Promise<Booking[]> {
    return this.bookings.listForUser(userId);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  findOne(@UserId() userId: string, @Param('id', ParseUUIDPipe) id: string): Promise<Booking> {
    return this.bookings.findOne(userId, id);
  }
}
