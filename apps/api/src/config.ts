export const config = {
  port: Number(process.env.PORT ?? 3001),
  databaseUrl:
    process.env.DATABASE_URL ?? 'postgres://ticketing:ticketing@localhost:5433/ticketing',
  dbPoolSize: Number(process.env.DB_POOL_SIZE ?? 20),
  holdSeconds: Number(process.env.HOLD_SECONDS ?? 120),
  expirySweepMs: Number(process.env.EXPIRY_SWEEP_MS ?? 15_000),
  availabilityCacheMs: Number(process.env.AVAILABILITY_CACHE_MS ?? 1000),
  paymentLatencyMs: Number(process.env.PAYMENT_LATENCY_MS ?? 100),
};
