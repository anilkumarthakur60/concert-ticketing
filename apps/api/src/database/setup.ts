import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TierCode } from '@ticketing/contracts';
import type { Pool } from 'pg';

const TIERS: { code: TierCode; name: string; priceCents: number; labelPrefix: string }[] = [
  { code: 'VIP', name: 'VIP', priceCents: 10_000, labelPrefix: 'VIP' },
  { code: 'FRONT_ROW', name: 'Front Row', priceCents: 5_000, labelPrefix: 'FR' },
  { code: 'GA', name: 'General Admission', priceCents: 1_000, labelPrefix: 'GA' },
];

export type Inventory = Record<TierCode, number>;

export const DEFAULT_INVENTORY: Inventory = { VIP: 20, FRONT_ROW: 50, GA: 200 };

export async function applySchema(pool: Pool): Promise<void> {
  await pool.query(await readFile(join(__dirname, '../../db/schema.sql'), 'utf8'));
}

export async function seed(pool: Pool, inventory: Inventory = DEFAULT_INVENTORY): Promise<void> {
  for (const [index, tier] of TIERS.entries()) {
    await pool.query(
      `INSERT INTO tiers (code, name, price_cents, sort_order)
       VALUES ($1, $2, $3, $4) ON CONFLICT (code) DO NOTHING`,
      [tier.code, tier.name, tier.priceCents, index],
    );
    await pool.query(
      `INSERT INTO tickets (label, tier_code)
       SELECT $1::text || '-' || lpad(n::text, 3, '0'), $2
       FROM generate_series(1, $3::int) AS n
       ON CONFLICT (label) DO NOTHING`,
      [tier.labelPrefix, tier.code, inventory[tier.code]],
    );
  }
}

export async function clear(pool: Pool): Promise<void> {
  await pool.query('TRUNCATE tickets, booking_items, bookings, tiers RESTART IDENTITY');
}
