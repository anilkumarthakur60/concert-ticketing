import { Controller, Get, Header } from '@nestjs/common';
import type { AvailableTicket, TierAvailability } from '@ticketing/contracts';
import { TicketsService } from './tickets.service';

// Browsers revalidate every time. A CDN may share a response for one second.
const CACHE_CONTROL = 'public, max-age=0, s-maxage=1';

@Controller()
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}

  @Get('tiers')
  @Header('Cache-Control', CACHE_CONTROL)
  listTiers(): Promise<TierAvailability[]> {
    return this.tickets.listTiers();
  }

  @Get('tickets')
  @Header('Cache-Control', CACHE_CONTROL)
  listAvailable(): Promise<AvailableTicket[]> {
    return this.tickets.listAvailable();
  }
}
