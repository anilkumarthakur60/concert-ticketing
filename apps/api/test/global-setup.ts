import { Client, Pool } from 'pg';
import { applySchema } from '../src/database/setup';
import { adminUrl, TEST_DATABASE } from './env';

export default async function globalSetup(): Promise<void> {
  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${TEST_DATABASE} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${TEST_DATABASE}`);
  await admin.end();

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  await applySchema(pool);
  await pool.end();
}
