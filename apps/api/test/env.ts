export const TEST_DATABASE = 'ticketing_test';

const serverUrl = process.env.TEST_SERVER_URL ?? 'postgres://ticketing:ticketing@localhost:5433';

export const adminUrl = `${serverUrl}/postgres`;

process.env.DATABASE_URL = `${serverUrl}/${TEST_DATABASE}`;
process.env.PAYMENT_LATENCY_MS = '20';
process.env.AVAILABILITY_CACHE_MS = '200';
process.env.EXPIRY_SWEEP_MS = '3600000';
