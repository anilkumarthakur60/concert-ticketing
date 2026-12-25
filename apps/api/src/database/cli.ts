import { Pool } from 'pg';
import { config } from '../config';
import { applySchema, clear, seed } from './setup';

async function main(): Promise<void> {
  const pool = new Pool({ connectionString: config.databaseUrl });
  try {
    await applySchema(pool);
    if (process.argv.includes('--reset')) await clear(pool);
    await seed(pool);
    console.log('Database ready.');
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
