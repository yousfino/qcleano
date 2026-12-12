import { randomUUID } from 'node:crypto';
import { bearerTokenHash } from '../auth/session-token.js';
import { ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { BookingDatabase } from './database.js';
import { assertQuoteUsable, priceQuote, type Pricing, type Quote, type Selection, type Service } from './quote.js';

type PublicQuote = Omit<Quote, 'customerId' | 'propertyId'>;

const quoteProjection = `
  customer_id AS "customerId", property_id AS "propertyId",
  service_snapshot AS lines, services_total_cents::float8 AS "servicesTotalCents",
  maximum_total_cents::float8 AS "maximumTotalCents", pricing_version AS "pricingVersion",
  currency, (extract(epoch FROM expires_at) * 1000)::float8 AS "expiresAtMs"
`;

function publicQuote(quote: Quote): PublicQuote {
  const { lines, servicesTotalCents, maximumTotalCents, pricingVersion, currency, expiresAtMs } = quote;
  return { lines, servicesTotalCents, maximumTotalCents, pricingVersion, currency, expiresAtMs };
}

async function verifyProperty(client: PoolClient, customerId: string, propertyId: string) {
  const { rowCount } = await client.query(
    `SELECT id FROM properties WHERE id = $1 AND customer_id = $2 AND active
     AND latitude IS NOT NULL AND longitude IS NOT NULL FOR SHARE`,
    [propertyId, customerId],
  );
  if (!rowCount) throw new NotFoundException('Bookable property not found.');
}

@Injectable()
export class BookingService {
  constructor(private readonly database: BookingDatabase) {}

  async authenticate(authorization: string | undefined): Promise<string> {
    const tokenHash = bearerTokenHash(authorization);
    if (!tokenHash) throw new UnauthorizedException();
    const { rows } = await this.database.connection.query<{ id: string; role: string }>(
      `SELECT a.id, a.role FROM sessions s JOIN accounts a ON a.id = s.account_id
       WHERE s.token_hash = $1 AND s.expires_at > clock_timestamp()`,
      [tokenHash],
    );
    const account = rows[0];
    if (!account) throw new UnauthorizedException();
    if (account.role !== 'customer') throw new ForbiddenException();
    return account.id;
  }

  async listServices() {
    const { rows } = await this.database.connection.query<Omit<Service, 'active'>>(
      `SELECT id, name, room_price_cents::float8 AS "roomPriceCents",
         base_price_cents::float8 AS "basePriceCents"
       FROM services WHERE active ORDER BY name, id`,
    );
    return rows;
  }

  async findByQuote(customerId: string, quoteId: string) {
    const { rows: [booking] } = await this.database.connection.query<Quote & { id: string }>(
      `SELECT b.id, ${quoteProjection}
       FROM bookings b JOIN booking_quotes q ON q.id = b.quote_id
       WHERE q.id = $1 AND q.customer_id = $2`,
      [quoteId, customerId],
    );
    if (!booking) throw new NotFoundException('Booking not found.');
    return { id: booking.id, quoteId, status: 'pending' as const, quote: publicQuote(booking) };
  }

  async createQuote(customerId: string, propertyId: string, selections: readonly Selection[]) {
    return this.database.transaction(async (client) => {
      await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      await verifyProperty(client, customerId, propertyId);
      const catalog = await client.query<Service>(
        `SELECT id, name, active, room_price_cents::float8 AS "roomPriceCents",
             base_price_cents::float8 AS "basePriceCents"
         FROM services WHERE id = ANY($1::uuid[])`,
        [selections.map((selection) => selection.serviceId)],
      );
      const { rows: plans } = await client.query<Pricing>(
        `SELECT version, maximum_travel_fee_cents::float8 AS "maximumTravelFeeCents",
             rounding_cents AS "roundingCents" FROM pricing WHERE singleton`,
      );
      const pricing = plans[0];
      if (!pricing) throw new ServiceUnavailableException('Booking pricing is unavailable.');
      const quote = priceQuote({
        customerId, propertyId, selections, pricing, nowMs: Date.now(),
        services: new Map(catalog.rows.map((service) => [service.id, service])),
      });
      const id = randomUUID();
      await client.query(
        `INSERT INTO booking_quotes
         (id, property_id, customer_id, service_snapshot, services_total_cents,
          maximum_total_cents, pricing_version, currency, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, propertyId, customerId, JSON.stringify(quote.lines), quote.servicesTotalCents,
          quote.maximumTotalCents, quote.pricingVersion, quote.currency, new Date(quote.expiresAtMs)],
      );
      return { id, ...publicQuote(quote) };
    });
  }

  async createBooking(customerId: string, propertyId: string, quoteId: string) {
    return this.database.transaction(async (client) => {
      const { rows } = await client.query<Quote>(
        `SELECT ${quoteProjection} FROM booking_quotes
         WHERE id = $1 AND customer_id = $2 FOR UPDATE`,
        [quoteId, customerId],
      );
      const quote = rows[0];
      const { rowCount } = await client.query('SELECT id FROM bookings WHERE quote_id = $1', [quoteId]);
      assertQuoteUsable(quote, { customerId, propertyId, nowMs: Date.now(), alreadyUsed: Boolean(rowCount) });
      await verifyProperty(client, customerId, propertyId);
      const id = randomUUID();
      await client.query('INSERT INTO bookings (id, quote_id) VALUES ($1, $2)', [id, quoteId]);
      return { id, quoteId, status: 'pending' as const, quote: publicQuote(quote) };
    });
  }
}
