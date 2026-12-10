import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { BookingDatabase } from './database.js';

const database = new BookingDatabase();
try {
  const sql = await readFile(new URL('../../db/001-booking.sql', import.meta.url), 'utf8');
  const checksum = createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex');
  await database.transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(803251012)');
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version integer PRIMARY KEY, checksum text NOT NULL
    )`);
    const { rows } = await client.query<{ checksum: string }>(
      'SELECT checksum FROM schema_migrations WHERE version = 1',
    );
    if (rows[0]) {
      if (rows[0].checksum !== checksum) throw new Error('Migration 001 checksum changed.');
      return;
    }
    await client.query(sql);
    await client.query('INSERT INTO schema_migrations VALUES (1, $1)', [checksum]);
  });
} finally {
  await database.onApplicationShutdown();
}
