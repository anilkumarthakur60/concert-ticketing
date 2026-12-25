import { setTimeout as sleep } from 'node:timers/promises';
import { Injectable, Logger } from '@nestjs/common';
import { config } from '../config';

export interface ChargeRequest {
  bookingId: string;
  amountCents: number;
  simulateFailure: boolean;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  async charge(request: ChargeRequest): Promise<'succeeded' | 'declined'> {
    await sleep(config.paymentLatencyMs);
    return request.simulateFailure ? 'declined' : 'succeeded';
  }

  async refund(bookingId: string): Promise<void> {
    this.logger.warn(`Simulated refund for booking ${bookingId}`);
  }
}
