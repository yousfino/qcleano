import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { BookingDatabase } from './database.js';

const directory = new URL('../../db/', import.meta.url);
const files = (await readdir(directory)).filter((name) => /^\d{3}-.+\.sql$/.test(name)).sort();
const migrations = await Promise.all(files.map(async (name) => {
  const sql = await readFile(new URL(name, directory), 'utf8');
  return {
    version: Number(name.slice(0, 3)),
    sql,
    checksum: createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex'),
  };
}));
if (migrations.some(({ version }, index) => version !== index + 1)) {
  throw new Error('Migration versions must be consecutive and unique.');
}

const database = new BookingDatabase();
try {
  await database.transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(803251012)');
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version integer PRIMARY KEY, checksum text NOT NULL
    )`);
    const { rows } = await client.query<{ version: number; checksum: string }>(
      'SELECT version, checksum FROM schema_migrations ORDER BY version',
    );
    for (const [index, applied] of rows.entries()) {
      const migration = migrations[index];
      if (migration?.version !== applied.version || migration.checksum !== applied.checksum) {
        throw new Error(`Migration ${applied.version} is missing, out of order, or changed.`);
      }
    }
    for (const migration of migrations.slice(rows.length)) {
      await client.query(migration.sql);
      await client.query('INSERT INTO schema_migrations VALUES ($1, $2)', [migration.version, migration.checksum]);
    }
  });
} finally {
  await database.onApplicationShutdown();
}
