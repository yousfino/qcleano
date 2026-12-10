import { Injectable, Logger, OnApplicationShutdown, ServiceUnavailableException } from '@nestjs/common';
import { Pool, type PoolClient } from 'pg';

@Injectable()
export class BookingDatabase implements OnApplicationShutdown {
  private readonly pool?: Pool;

  constructor() {
    if (process.env.DATABASE_URL) {
      this.pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000 });
      this.pool.on('error', () => new Logger(BookingDatabase.name).warn('An idle database connection was lost.'));
    }
  }

  get connection(): Pool {
    if (!this.pool) throw new ServiceUnavailableException('Booking database is unavailable.');
    return this.pool;
  }

  async transaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.connection.connect();
    let destroy = false;
    try {
      await client.query('BEGIN');
      const result = await run(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        destroy = true;
      }
      throw error;
    } finally {
      client.release(destroy);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool?.end();
  }
}
