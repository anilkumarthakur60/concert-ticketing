CREATE TABLE IF NOT EXISTS tiers (
  code        text PRIMARY KEY,
  name        text NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents > 0),
  sort_order  integer NOT NULL
);

CREATE TABLE IF NOT EXISTS bookings (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         text NOT NULL,
  idempotency_key uuid NOT NULL,
  request_hash    text NOT NULL,
  status          text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'confirmed', 'failed', 'expired')),
  total_cents     integer NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,
  UNIQUE (user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS bookings_pending_expiry
  ON bookings (expires_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS bookings_by_user
  ON bookings (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS booking_items (
  booking_id       uuid NOT NULL REFERENCES bookings (id),
  tier_code        text NOT NULL REFERENCES tiers (code),
  quantity         integer NOT NULL CHECK (quantity > 0),
  unit_price_cents integer NOT NULL,
  PRIMARY KEY (booking_id, tier_code)
);

CREATE TABLE IF NOT EXISTS tickets (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  label      text NOT NULL UNIQUE,
  tier_code  text NOT NULL REFERENCES tiers (code),
  status     text NOT NULL DEFAULT 'available'
             CHECK (status IN ('available', 'held', 'booked')),
  booking_id uuid REFERENCES bookings (id),
  CHECK ((status = 'available') = (booking_id IS NULL))
);

CREATE INDEX IF NOT EXISTS tickets_available
  ON tickets (tier_code, id) WHERE status = 'available';
CREATE INDEX IF NOT EXISTS tickets_by_booking
  ON tickets (booking_id) WHERE booking_id IS NOT NULL;
