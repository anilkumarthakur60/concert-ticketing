import { Injectable, NotFoundException } from '@nestjs/common';
import type { Booking } from '@ticketing/contracts';
import { PaymentsService } from '../payments/payments.service';
import { TicketsService } from '../tickets/tickets.service';
import { BookingsRepository } from './bookings.repository';
import { CreateBookingDto } from './create-booking.dto';

@Injectable()
export class BookingsService {
  constructor(
    private readonly bookings: BookingsRepository,
    private readonly payments: PaymentsService,
    private readonly tickets: TicketsService,
  ) {}

  async create(
    userId: string,
    idempotencyKey: string,
    request: CreateBookingDto,
  ): Promise<{ booking: Booking; replayed: boolean }> {
    const { bookingId, created, totalCents } = await this.bookings.reserve(
      userId,
      idempotencyKey,
      request,
    );
    if (created) {
      this.tickets.clearCache();
      await this.pay(bookingId, totalCents, request.simulatePaymentFailure ?? false);
    }
    return { booking: await this.findOne(userId, bookingId), replayed: !created };
  }

  async findOne(userId: string, bookingId: string): Promise<Booking> {
    const booking = await this.bookings.findOne(userId, bookingId);
    if (!booking) throw new NotFoundException('Booking not found');
    return booking;
  }

  listForUser(userId: string): Promise<Booking[]> {
    return this.bookings.listForUser(userId);
  }

  async expireStaleHolds(): Promise<number> {
    const expiredIds = await this.bookings.expireStale();
    if (expiredIds.length > 0) this.tickets.clearCache();
    for (const id of expiredIds) await this.payments.refund(id);
    return expiredIds.length;
  }

  // Runs outside any transaction, so a slow payment doesn't hold row locks.
  private async pay(
    bookingId: string,
    amountCents: number,
    simulateFailure: boolean,
  ): Promise<void> {
    const result = await this.payments.charge({ bookingId, amountCents, simulateFailure });
    const paid = result === 'succeeded';
    const settled = await this.bookings.settle(bookingId, paid);
    this.tickets.clearCache();

    // The hold expired while the payment was running.
    if (paid && !settled) await this.payments.refund(bookingId);
  }
}
