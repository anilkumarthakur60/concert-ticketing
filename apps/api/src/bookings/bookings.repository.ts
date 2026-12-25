import { createHash } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { Booking } from '@ticketing/contracts';
import type { PoolClient } from 'pg';
import { config } from '../config';
import { DatabaseService } from '../database/database.service';
import { BookingError } from './booking.errors';
import { BookingItemDto, CreateBookingDto } from './create-booking.dto';

interface Reservation {
  bookingId: string;
  created: boolean;
  totalCents: number;
}

const BOOKING_SELECT = `
  SELECT b.id, b.status, b.total_cents AS "totalCents", b.created_at AS "createdAt",
         (SELECT coalesce(json_agg(json_build_object(
                   'tier', i.tier_code,
                   'quantity', i.quantity,
                   'unitPriceCents', i.unit_price_cents) ORDER BY t.sort_order), '[]')
          FROM booking_items i JOIN tiers t ON t.code = i.tier_code
          WHERE i.booking_id = b.id) AS items,
         (SELECT coalesce(json_agg(k.label ORDER BY k.id), '[]')
          FROM tickets k WHERE k.booking_id = b.id) AS tickets
  FROM bookings b`;

@Injectable()
export class BookingsRepository {
  constructor(private readonly db: DatabaseService) {}

  async findOne(userId: string, bookingId: string): Promise<Booking | undefined> {
    const { rows } = await this.db.query<Booking>(
      `${BOOKING_SELECT} WHERE b.id = $1 AND b.user_id = $2`,
      [bookingId, userId],
    );
    return rows[0];
  }

  async listForUser(userId: string): Promise<Booking[]> {
    const { rows } = await this.db.query<Booking>(
      `${BOOKING_SELECT} WHERE b.user_id = $1 ORDER BY b.created_at DESC LIMIT 50`,
      [userId],
    );
    return rows;
  }

  reserve(userId: string, idempotencyKey: string, request: CreateBookingDto): Promise<Reservation> {
    const requestHash = hashRequest(request);

    return this.db.transaction(async (tx) => {
      // The unique (user_id, idempotency_key) index stops a repeat from booking again.
      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO bookings (user_id, idempotency_key, request_hash, expires_at)
         VALUES ($1, $2, $3, now() + make_interval(secs => $4))
         ON CONFLICT (user_id, idempotency_key) DO NOTHING
         RETURNING id`,
        [userId, idempotencyKey, requestHash, config.holdSeconds],
      );
      if (!inserted.rows[0]) {
        return this.findReservation(tx, userId, idempotencyKey, requestHash);
      }

      const bookingId = inserted.rows[0].id;
      for (const item of request.items) await this.holdTickets(tx, bookingId, item);

      const total = await tx.query<{ total_cents: number }>(
        `UPDATE bookings SET total_cents =
           (SELECT sum(quantity * unit_price_cents) FROM booking_items WHERE booking_id = $1)
         WHERE id = $1
         RETURNING total_cents`,
        [bookingId],
      );
      return { bookingId, created: true, totalCents: total.rows[0].total_cents };
    });
  }

  settle(bookingId: string, paid: boolean): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      // Only a pending booking can be settled, so this can't race with expireStale().
      const updated = await tx.query(
        `UPDATE bookings SET status = $2 WHERE id = $1 AND status = 'pending'`,
        [bookingId, paid ? 'confirmed' : 'failed'],
      );
      if (updated.rowCount === 0) return false;

      if (paid) {
        await tx.query(`UPDATE tickets SET status = 'booked' WHERE booking_id = $1`, [bookingId]);
      } else {
        await this.releaseTickets(tx, [bookingId]);
      }
      return true;
    });
  }

  expireStale(): Promise<string[]> {
    return this.db.transaction(async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        `WITH stale AS MATERIALIZED (
           SELECT id FROM bookings
           WHERE status = 'pending' AND expires_at < now()
           ORDER BY expires_at
           LIMIT 100
           FOR UPDATE SKIP LOCKED
         )
         UPDATE bookings b SET status = 'expired'
         FROM stale WHERE b.id = stale.id
         RETURNING b.id`,
      );
      const ids = rows.map((row) => row.id);
      await this.releaseTickets(tx, ids);
      return ids;
    });
  }

  // Prevents double-booking. FOR UPDATE locks the picked rows until commit, and
  // SKIP LOCKED makes other buyers take the next free tickets instead of waiting.
  // MATERIALIZED is needed so the LIMIT is only evaluated once.
  private async holdTickets(
    tx: PoolClient,
    bookingId: string,
    item: BookingItemDto,
  ): Promise<void> {
    const held = await tx.query(
      `WITH picked AS MATERIALIZED (
         SELECT id FROM tickets
         WHERE tier_code = $2 AND status = 'available'
         ORDER BY id
         LIMIT $3
         FOR UPDATE SKIP LOCKED
       )
       UPDATE tickets t SET status = 'held', booking_id = $1
       FROM picked WHERE t.id = picked.id`,
      [bookingId, item.tier, item.quantity],
    );
    if (held.rowCount !== item.quantity) {
      throw new BookingError(
        HttpStatus.CONFLICT,
        'INSUFFICIENT_TICKETS',
        'Not enough tickets are available for this order.',
      );
    }
    await tx.query(
      `INSERT INTO booking_items (booking_id, tier_code, quantity, unit_price_cents)
       SELECT $1, code, $3, price_cents FROM tiers WHERE code = $2`,
      [bookingId, item.tier, item.quantity],
    );
  }

  private async findReservation(
    tx: PoolClient,
    userId: string,
    idempotencyKey: string,
    requestHash: string,
  ): Promise<Reservation> {
    const { rows } = await tx.query<{ id: string; request_hash: string; total_cents: number }>(
      `SELECT id, request_hash, total_cents FROM bookings
       WHERE user_id = $1 AND idempotency_key = $2`,
      [userId, idempotencyKey],
    );
    const existing = rows[0];
    if (existing.request_hash !== requestHash) {
      throw new BookingError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'IDEMPOTENCY_KEY_REUSED',
        'This Idempotency-Key was already used for a different order.',
      );
    }
    return { bookingId: existing.id, created: false, totalCents: existing.total_cents };
  }

  private async releaseTickets(tx: PoolClient, bookingIds: string[]): Promise<void> {
    await tx.query(
      `UPDATE tickets SET status = 'available', booking_id = NULL
       WHERE booking_id = ANY($1::uuid[])`,
      [bookingIds],
    );
  }
}

function hashRequest(request: CreateBookingDto): string {
  const items = request.items.map((item) => `${item.tier}:${item.quantity}`).sort();
  return createHash('sha256')
    .update(JSON.stringify([items, request.simulatePaymentFailure ?? false]))
    .digest('hex');
}
