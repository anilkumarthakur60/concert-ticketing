import { Module } from '@nestjs/common';
import { BookingsModule } from './bookings/bookings.module';
import { DatabaseModule } from './database/database.module';
import { HealthController } from './health/health.controller';
import { TicketsModule } from './tickets/tickets.module';

@Module({
  imports: [DatabaseModule, TicketsModule, BookingsModule],
  controllers: [HealthController],
})
export class AppModule {}
