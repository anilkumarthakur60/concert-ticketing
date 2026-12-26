import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Booking, CreateBookingRequest, TierAvailability } from '@ticketing/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { BookingsService } from '../src/bookings/bookings.service';
import { configureApp } from '../src/configure-app';
import { DatabaseService } from '../src/database/database.service';
import { clear, seed } from '../src/database/setup';
import { TicketsService } from '../src/tickets/tickets.service';
import { PaymentsService } from '../src/payments/payments.service';

describe('Bookings API', () => {
  let app: INestApplication;
  let db: DatabaseService;
  let payments: PaymentsService;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.listen(0);
    db = app.get(DatabaseService);
    payments = app.get(PaymentsService);
  });

  beforeEach(async () => {
    await clear(db.pool);
    await seed(db.pool, { VIP: 5, FRONT_ROW: 10, GA: 20 });
    app.get(TicketsService).clearCache();
  });

  afterEach(() => jest.restoreAllMocks());
  afterAll(() => app.close());

  const book = (body: CreateBookingRequest, key: string = randomUUID(), user = 'maya') =>
    request(app.getHttpServer())
      .post('/api/bookings')
      .set('X-User-Id', user)
      .set('Idempotency-Key', key)
      .send(body);

  const available = async (tier: string): Promise<number> => {
    const response = await request(app.getHttpServer()).get('/api/tiers').expect(200);
    return (response.body as TierAvailability[]).find((t) => t.code === tier)!.available;
  };

  const countByStatus = (responses: { status: number }[], status: number) =>
    responses.filter((response) => response.status === status).length;

  it('books several tiers in one order', async () => {
    const response = await book({
      items: [
        { tier: 'VIP', quantity: 2 },
        { tier: 'GA', quantity: 1 },
      ],
    }).expect(201);

    expect(response.body).toMatchObject({
      status: 'confirmed',
      totalCents: 21_000,
      tickets: ['VIP-001', 'VIP-002', 'GA-001'],
    });
    expect(await available('VIP')).toBe(3);
    expect(await available('GA')).toBe(19);
  });

  it('lists only tickets that are still available', async () => {
    await book({ items: [{ tier: 'VIP', quantity: 4 }] }).expect(201);
    const response = await request(app.getHttpServer()).get('/api/tickets').expect(200);
    const vip = response.body.filter((ticket: { tier: string }) => ticket.tier === 'VIP');
    expect(vip.map((ticket: { label: string }) => ticket.label)).toEqual(['VIP-005']);
  });

  describe('concurrency', () => {
    beforeEach(async () => {
      await Promise.all(Array.from({ length: 20 }, () => db.query('SELECT pg_sleep(0.05)')));
    });

    it('skips a ticket another transaction is taking, without waiting for it', async () => {
      const other = await db.pool.connect();
      try {
        await other.query('BEGIN');
        await other.query(`SELECT id FROM tickets WHERE label = 'VIP-001' FOR UPDATE`);
        const response = await book({ items: [{ tier: 'VIP', quantity: 1 }] })
          .timeout(2000)
          .expect(201);
        expect(response.body.tickets).toEqual(['VIP-002']);
      } finally {
        await other.query('ROLLBACK');
        other.release();
      }
    });

    it('lets exactly one of 50 simultaneous buyers have the last ticket', async () => {
      await book({ items: [{ tier: 'VIP', quantity: 4 }] }).expect(201);

      const responses = await Promise.all(
        Array.from({ length: 50 }, (_, i) =>
          book({ items: [{ tier: 'VIP', quantity: 1 }] }, randomUUID(), `user-${i}`),
        ),
      );

      expect(countByStatus(responses, 201)).toBe(1);
      expect(countByStatus(responses, 409)).toBe(49);
      const winner = responses.find((response) => response.status === 201)!;
      expect(winner.body.tickets).toEqual(['VIP-005']);
      expect(await available('VIP')).toBe(0);
    });

    it('never assigns a ticket twice when demand far exceeds supply', async () => {
      const responses = await Promise.all(
        Array.from({ length: 100 }, (_, i) =>
          book({ items: [{ tier: 'GA', quantity: 1 + (i % 3) }] }, randomUUID(), `user-${i}`),
        ),
      );

      const confirmed = responses.filter((response) => response.status === 201);
      const bookings = confirmed.map((response) => response.body as Booking);
      const labels = bookings.flatMap((booking) => booking.tickets);
      for (const booking of bookings) {
        expect(booking.tickets).toHaveLength(booking.items[0].quantity);
      }
      expect(confirmed.length).toBeGreaterThan(0);
      expect(confirmed.length + countByStatus(responses, 409)).toBe(100);
      expect(new Set(labels).size).toBe(labels.length);
      expect(labels.length + (await available('GA'))).toBe(20);
    });

    it('books once when the same request arrives 20 times at once', async () => {
      const charge = jest.spyOn(payments, 'charge');
      const key = randomUUID();
      const responses = await Promise.all(
        Array.from({ length: 20 }, () => book({ items: [{ tier: 'VIP', quantity: 1 }] }, key)),
      );

      expect(countByStatus(responses, 201)).toBe(1);
      expect(new Set(responses.map((response) => response.body.id)).size).toBe(1);
      expect(charge).toHaveBeenCalledTimes(1);
      expect(await available('VIP')).toBe(4);
    });
  });

  it('holds nothing when one tier in the order is short', async () => {
    const response = await book({
      items: [
        { tier: 'GA', quantity: 2 },
        { tier: 'VIP', quantity: 6 },
      ],
    }).expect(409);

    expect(response.body.code).toBe('INSUFFICIENT_TICKETS');
    expect(await available('GA')).toBe(20);
    expect(await available('VIP')).toBe(5);
  });

  describe('payment', () => {
    it('releases the tickets when payment fails, and replays that outcome', async () => {
      const key = randomUUID();
      const body = { items: [{ tier: 'VIP' as const, quantity: 2 }], simulatePaymentFailure: true };

      const first = await book(body, key).expect(402);
      expect(first.body.code).toBe('PAYMENT_FAILED');
      await book(body, key).expect(402);
      expect(await available('VIP')).toBe(5);
    });

    it('keeps the hold when the outcome is unknown, then expires and refunds it', async () => {
      jest.spyOn(payments, 'charge').mockRejectedValue(new Error('provider timeout'));
      const refund = jest.spyOn(payments, 'refund');
      const key = randomUUID();
      const body = { items: [{ tier: 'VIP' as const, quantity: 2 }] };

      await book(body, key).expect(500);
      expect(await available('VIP')).toBe(3);
      const retry = await book(body, key).expect(202);
      expect(retry.body.status).toBe('pending');

      await db.query(`UPDATE bookings SET expires_at = now() - interval '1 second'`);
      expect(await app.get(BookingsService).expireStaleHolds()).toBe(1);

      expect(await available('VIP')).toBe(5);
      expect(refund).toHaveBeenCalledTimes(1);
      const late = await book(body, key).expect(409);
      expect(late.body.code).toBe('BOOKING_EXPIRED');
    });

    it('refunds a payment that succeeds after its hold expired', async () => {
      jest.spyOn(payments, 'charge').mockImplementation(async () => {
        await db.query(`UPDATE bookings SET expires_at = now() - interval '1 second'`);
        await app.get(BookingsService).expireStaleHolds();
        return 'succeeded';
      });
      const refund = jest.spyOn(payments, 'refund');

      const response = await book({ items: [{ tier: 'VIP', quantity: 1 }] }).expect(409);

      expect(response.body.code).toBe('BOOKING_EXPIRED');
      expect(refund).toHaveBeenCalled();
      expect(await available('VIP')).toBe(5);
    });
  });

  describe('availability cache', () => {
    const getTiers = () => request(app.getHttpServer()).get('/api/tiers');

    it('answers 50 simultaneous reads with one query', async () => {
      const query = jest.spyOn(db, 'query');
      const responses = await Promise.all(Array.from({ length: 50 }, () => getTiers()));
      expect(countByStatus(responses, 200)).toBe(50);
      expect(query).toHaveBeenCalledTimes(1);
    });

    it('shows a new booking immediately', async () => {
      expect(await available('VIP')).toBe(5);
      await book({ items: [{ tier: 'VIP', quantity: 2 }] }).expect(201);
      expect(await available('VIP')).toBe(3);
    });

    it('picks up changes made by other instances once it expires', async () => {
      expect(await available('VIP')).toBe(5);
      await db.query(`DELETE FROM tickets WHERE label = 'VIP-001'`);
      await new Promise((resolve) => setTimeout(resolve, 250));
      expect(await available('VIP')).toBe(4);
    });

    it('does not cache a failed query', async () => {
      jest.spyOn(db, 'query').mockRejectedValueOnce(new Error('database unavailable'));
      await getTiers().expect(500);
      await getTiers().expect(200);
    });

    it('lets a CDN cache availability but never bookings', async () => {
      await getTiers().expect('Cache-Control', 'public, max-age=0, s-maxage=1');
      await request(app.getHttpServer())
        .get('/api/bookings')
        .set('X-User-Id', 'maya')
        .expect('Cache-Control', 'no-store');
    });
  });

  describe('requests', () => {
    it('returns the original booking when a request is retried', async () => {
      const key = randomUUID();
      const first = await book({ items: [{ tier: 'GA', quantity: 2 }] }, key).expect(201);
      const retry = await book({ items: [{ tier: 'GA', quantity: 2 }] }, key).expect(200);
      expect(retry.body).toEqual(first.body);
      expect(await available('GA')).toBe(18);
    });

    it('rejects a key reused for a different order', async () => {
      const key = randomUUID();
      await book({ items: [{ tier: 'GA', quantity: 2 }] }, key).expect(201);
      const response = await book({ items: [{ tier: 'GA', quantity: 3 }] }, key).expect(422);
      expect(response.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
    });

    it.each([
      ['no items', { items: [] }],
      ['zero quantity', { items: [{ tier: 'GA', quantity: 0 }] }],
      ['fractional quantity', { items: [{ tier: 'GA', quantity: 1.5 }] }],
      ['too many tickets', { items: [{ tier: 'GA', quantity: 11 }] }],
      ['unknown tier', { items: [{ tier: 'BALCONY', quantity: 1 }] }],
      ['null item', { items: [null] }],
      [
        'repeated tier',
        {
          items: [
            { tier: 'GA', quantity: 1 },
            { tier: 'GA', quantity: 2 },
          ],
        },
      ],
    ])('rejects %s', async (_name, body) => {
      await book(body as CreateBookingRequest).expect(400);
    });

    it('requires a user and an idempotency key', async () => {
      const body = { items: [{ tier: 'GA', quantity: 1 }] };
      const server = app.getHttpServer();
      await request(server).post('/api/bookings').set('X-User-Id', 'maya').send(body).expect(400);
      await request(server)
        .post('/api/bookings')
        .set('Idempotency-Key', randomUUID())
        .send(body)
        .expect(400);
    });

    it("hides one user's booking from another", async () => {
      const { body } = await book({ items: [{ tier: 'GA', quantity: 1 }] }).expect(201);
      await request(app.getHttpServer())
        .get(`/api/bookings/${body.id}`)
        .set('X-User-Id', 'someone-else')
        .expect(404);
    });
  });
});
