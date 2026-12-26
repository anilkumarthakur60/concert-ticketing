import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module';
import { TicketsModule } from '../tickets/tickets.module';
import { BookingsController } from './bookings.controller';
import { BookingsRepository } from './bookings.repository';
import { BookingsService } from './bookings.service';
import { ExpiryWorker } from './expiry.worker';

@Module({
  imports: [PaymentsModule, TicketsModule],
  controllers: [BookingsController],
  providers: [BookingsService, BookingsRepository, ExpiryWorker],
})
export class BookingsModule {}
