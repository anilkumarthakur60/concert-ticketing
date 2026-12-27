# Concert Ticket Booking

Book VIP ($100), Front Row ($50) and General Admission ($10) tickets, without ever selling the same ticket twice.

- **Frontend:** Next.js (React + TypeScript), shadcn/ui, TanStack Query
- **Backend:** NestJS (TypeScript), plain SQL through `pg`
- **Database:** PostgreSQL

## Run it

You need Node.js 22.12+, pnpm 12 and Docker. Make sure Docker is running first.

```bash
pnpm install
pnpm db:up       # start Postgres on port 5433
pnpm db:setup    # create tables and tickets
pnpm dev         # start the API and the web app
```

- App: http://localhost:3000
- API docs (Swagger): http://localhost:3001/api/docs

After the first setup, you only need `pnpm db:up` and `pnpm dev`.

If the API logs `ECONNREFUSED` on port 5433, the database is not running. Start Docker, then run `pnpm db:up`.

| Command          | What it does                                                                      |
| ---------------- | --------------------------------------------------------------------------------- |
| `pnpm test`      | Runs the API tests against real Postgres, in a separate `ticketing_test` database |
| `pnpm typecheck` | Type-checks both apps                                                             |
| `pnpm build`     | Builds both apps                                                                  |
| `pnpm format`    | Formats the code with Prettier                                                    |
| `pnpm db:reset`  | Deletes all bookings and restores the original tickets                            |
| `pnpm db:down`   | Stops Postgres                                                                    |

To use your own Postgres, set `DATABASE_URL` for `db:setup` and `dev`, and `TEST_SERVER_URL` (server only, no database name) for the tests. Other settings are in [`config.ts`](apps/api/src/config.ts).

**Things to try:** open two browser windows as different users and buy the last VIP tickets, or switch on "Simulate a failed payment" and watch the tickets return to sale.

## Structure

```
apps/api             NestJS API
  db/schema.sql      tables, constraints and indexes
  src/bookings       reserve, pay, settle, expire
  src/payments       simulated payment provider
  src/tickets        availability
  test               API and concurrency tests
apps/web             Next.js app
packages/contracts   API types shared by both
```

## API

| Endpoint                | Purpose                                         |
| ----------------------- | ----------------------------------------------- |
| `GET /api/tiers`        | Price and remaining quantity per tier           |
| `GET /api/tickets`      | Every available ticket                          |
| `POST /api/bookings`    | Book and pay                                    |
| `GET /api/bookings`     | The user's 50 most recent bookings              |
| `GET /api/bookings/:id` | One booking                                     |
| `GET /api/health`       | Checks the instance and its database connection |

Booking endpoints need an `X-User-Id` header, which is the mocked identity. `POST /api/bookings` also needs an `Idempotency-Key` header containing a UUID.

| `POST /api/bookings` returns | Meaning                                                        |
| ---------------------------- | -------------------------------------------------------------- |
| `201`                        | Booked                                                         |
| `200`                        | Already booked with this key; the original booking is returned |
| `202`                        | The same request is still being processed                      |
| `402`                        | Payment failed; tickets released                               |
| `409`                        | Not enough tickets, or the hold expired                        |
| `422`                        | The key was already used for a different order                 |

## How double-booking is prevented

Each ticket is one database row. Booking has three steps:

```
1. reserve (transaction)     available -> held
2. charge  (no transaction)  call the payment provider
3. settle  (transaction)     held -> booked, or back to available
```

The key statement is in `holdTickets()` in [`bookings.repository.ts`](apps/api/src/bookings/bookings.repository.ts):

```sql
WITH picked AS MATERIALIZED (
  SELECT id FROM tickets
  WHERE tier_code = $2 AND status = 'available'
  ORDER BY id LIMIT $3
  FOR UPDATE SKIP LOCKED
)
UPDATE tickets t SET status = 'held', booking_id = $1
FROM picked WHERE t.id = picked.id
```

- **`FOR UPDATE`** locks the chosen rows, so no other transaction can take them.
- **`SKIP LOCKED`** sends other buyers to the next free rows instead of making them wait.
- **All or nothing:** if fewer rows are held than requested, the whole order rolls back.
- **The schema helps too:** a ticket has a single `booking_id`, and a `CHECK` keeps it consistent with the ticket's status.

### Other races and failures

| Situation                                      | What happens                                                                                                                                |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Double-click, or a retry after a lost response | A unique `(user_id, idempotency_key)` index allows one booking and one charge. The frontend reuses the key until it gets a definite answer. |
| Payment is declined                            | The tickets are released.                                                                                                                   |
| The server crashes during payment              | The hold expires after 2 minutes. A sweep that runs every 15 seconds releases the tickets and refunds any charge.                           |
| Payment succeeds after the hold expired        | Settling and expiring both update the booking only while it is `pending`, so one wins. If expiry wins, the payment is refunded.             |

### Evidence

The tests send 50 simultaneous requests for one last ticket, 100 orders for 20 tickets, and the same request 20 times at once. Another test locks a ticket in a second transaction and checks that a buyer gets the next one. With `FOR UPDATE SKIP LOCKED` removed, the tests that compete for tickets fail.

## Caching

Every open page polls availability, so `GET /api/tiers` and `GET /api/tickets` are cached:

- **In each API instance**, for 1 second. Simultaneous requests share one database query, so an instance runs each query about once a second however many people are watching. Bookings clear the cache, so faster changes mean more queries.
- **At a CDN**, through `Cache-Control: public, max-age=0, s-maxage=1`. Browsers revalidate each time, and unchanged data returns a small `304`.
- **Never for bookings.** The booking transaction reads the tickets directly, so a stale count cannot cause a double-booking. A user's own bookings are sent with `no-store`.

An instance clears its cache when it books, releases or expires tickets. Other instances catch up within a second.

## Decisions and trade-offs

| Decision                                     | Why                                                                       | Cost                                                                                                             |
| -------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Users choose a tier and quantity, not a seat | Matches the brief, and avoids many people competing for the same seat     | No seat map. Choosing seats would lock specific rows instead.                                                    |
| Row locks instead of a counter per tier      | Each ticket has a clear owner, and buyers do not queue on one counter row | More rows to store and update                                                                                    |
| `SKIP LOCKED` instead of waiting             | Fast under load, and buyers cannot deadlock on tickets                    | If the last tickets are held by an order that rolls back, another buyer may briefly be told there are not enough |
| Payment outside the transaction              | A slow provider does not hold locks or connections                        | Needs the `held` state and an expiry sweep                                                                       |
| Plain SQL instead of an ORM                  | The locking is easy to see and review                                     | Queries are typed by hand                                                                                        |
| In-memory cache instead of Redis             | One less service to run, and the data is small and short-lived            | Each instance has its own copy, so counts can differ for up to a second                                          |
| Polling every 5 seconds                      | Simple, and the booking transaction makes the final decision anyway       | Counts can be a few seconds old                                                                                  |
| Idempotent schema script                     | Enough for one version of the schema                                      | A real project needs versioned migrations                                                                        |

**Left out on purpose:** authentication, real payments, multiple concerts, rate limiting and cancellations.

**Global users:** prices are always in USD, times are stored in UTC and shown in the visitor's time zone, and an order works the same from any country.

## Running at scale

This section describes a design. Apart from the caching above, it is not implemented, and none of these targets have been load-tested.

### Load: 1M daily users, 50,000 at once

If all 50,000 users poll both read endpoints every 5 seconds, that is about 20,000 reads per second. If each of them books once a minute at peak, that is about 830 bookings per second. So reads and writes need different treatment.

- **Reads:** put a CDN in front of the API. The cache headers are already in place. Almost no polling reaches the API, and slightly old counts are already acceptable. For large venues, page the ticket list instead of returning every ticket.
- **API:** instances keep nothing except a one-second cache, so they scale horizontally behind a load balancer. PgBouncer keeps the number of Postgres connections under control.
- **Writes:** booking transactions are short and use small partial indexes. If one popular sale creates too much contention, split its tickets into buckets and start each buyer at a random one. With many concerts, partition by concert.
- **Spikes:** a waiting room admits buyers at a rate the database can handle. Rate limits slow down bots.

### Booking p95 under 500 ms

- The database work is a few short, indexed queries, and buyers do not wait for each other's ticket locks.
- The payment provider is the main risk, since a real one can take longer than 500 ms by itself. I would return `202` as soon as the tickets are held, process the payment through a queue and the provider's webhook, and let the page follow the booking's status. The `pending` status already supports this.
- Distance matters too: a cross-continent round trip can take 200 to 300 ms. Entering through a nearby edge location with reused connections avoids extra round trips.
- I would track p95 for reserve, payment and settle separately, plus lock and connection-pool waits.

### Availability of 99.99%

That allows about 52 minutes of downtime per year.

- **Within a region:** run API instances in at least three availability zones, with health checks and rolling deploys. Postgres has a synchronous standby in another zone and fails over automatically. Synchronous replication means a failover does not lose confirmed bookings.
- **Across regions:** static pages and cached availability are served worldwide. Each concert has one home region that accepts its bookings, because two regions selling the same tickets would risk double-booking or need slow cross-region agreement. An asynchronous replica in a second region covers a regional outage.
- **The trade-off:** I choose consistency over availability for bookings. If the primary is unreachable, booking pauses while browsing continues from a read replica. Failing over to another region can lose the last few seconds of writes, so those bookings must be reconciled with the payment provider before sales resume.
- **Failure handling:** use timeouts and a circuit breaker for payments. Refunds should go through an outbox table, so that a crash cannot lose one. Today a refund is a direct call to the simulator.
- **Operations:** alert on error budget, failed payments, expired holds and replication lag. Practise failovers and backup restores.
