import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { config } from '../config';
import { BookingsService } from './bookings.service';

@Injectable()
export class ExpiryWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ExpiryWorker.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly bookings: BookingsService) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.sweep(), config.expirySweepMs);
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  private async sweep(): Promise<void> {
    try {
      const count = await this.bookings.expireStaleHolds();
      if (count > 0) this.logger.log(`Expired ${count} stale booking(s)`);
    } catch (error) {
      this.logger.error('Expiry sweep failed', error instanceof Error ? error.stack : error);
    }
  }
}
