import { Injectable } from '@nestjs/common';
import type { AvailableTicket, TierAvailability } from '@ticketing/contracts';
import { config } from '../config';
import { DatabaseService } from '../database/database.service';
import { TtlCache } from './ttl-cache';

@Injectable()
export class TicketsService {
  private readonly cache = new TtlCache(config.availabilityCacheMs);

  constructor(private readonly db: DatabaseService) {}

  listTiers(): Promise<TierAvailability[]> {
    return this.cache.get('tiers', () => this.queryTiers());
  }

  listAvailable(): Promise<AvailableTicket[]> {
    return this.cache.get('tickets', () => this.queryAvailable());
  }

  clearCache(): void {
    this.cache.clear();
  }

  private async queryTiers(): Promise<TierAvailability[]> {
    const { rows } = await this.db.query<TierAvailability>(
      `SELECT t.code, t.name, t.price_cents AS "priceCents",
              count(k.id)::int AS total,
              (count(k.id) FILTER (WHERE k.status = 'available'))::int AS available
       FROM tiers t
       LEFT JOIN tickets k ON k.tier_code = t.code
       GROUP BY t.code
       ORDER BY t.sort_order`,
    );
    return rows;
  }

  private async queryAvailable(): Promise<AvailableTicket[]> {
    const { rows } = await this.db.query<AvailableTicket>(
      `SELECT k.id::int AS id, k.label, k.tier_code AS tier
       FROM tickets k
       JOIN tiers t ON t.code = k.tier_code
       WHERE k.status = 'available'
       ORDER BY t.sort_order, k.id`,
    );
    return rows;
  }
}
