import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { NestFactory } from '@nestjs/core';
import { Pool } from 'pg';
import { AppModule } from '../app.js';

test('creates owned properties and consumes each persisted quote once under concurrent HTTP requests', async () => {
  assert.ok(process.env.DATABASE_URL, 'Set DATABASE_URL to a disposable migrated test database.');
  assert.match(new URL(process.env.DATABASE_URL).pathname, /_test$/, 'Use a database with a _test suffix.');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const app = await NestFactory.create(AppModule, { logger: false });
  try {
    const customer = randomUUID();
    const other = randomUUID();
    const admin = randomUUID();
    const otherProperty = randomUUID();
    const missingCoordinates = randomUUID();
    const service = randomUUID();
    const token = randomBytes(32).toString('base64url');
    const otherToken = randomBytes(32).toString('base64url');
    const adminToken = randomBytes(32).toString('base64url');
    const expiredToken = randomBytes(32).toString('base64url');

    await pool.query("INSERT INTO accounts VALUES ($1, 'customer'), ($2, 'customer'), ($3, 'admin')", [customer, other, admin]);
    for (const [value, owner, expires] of [
      [token, customer, '1 hour'], [otherToken, other, '1 hour'],
      [adminToken, admin, '1 hour'], [expiredToken, customer, '-1 second'],
    ]) {
      await pool.query('INSERT INTO sessions VALUES ($1, $2, now() + $3::interval)', [
        createHash('sha256').update(value).digest(), owner, expires,
      ]);
    }
    await pool.query(
      'INSERT INTO properties (id, customer_id, latitude, longitude) VALUES ($1,$2,-33.86,151.21), ($3,$4,NULL,NULL)',
      [otherProperty, other, missingCoordinates, customer],
    );
    await pool.query("INSERT INTO services VALUES ($1,'Cleaning',true,1,49)", [service]);
    await pool.query(
      `INSERT INTO pricing VALUES (true,1,5,1) ON CONFLICT (singleton) DO UPDATE SET
       version = 1, maximum_travel_fee_cents = 5, rounding_cents = 1`,
    );

    await app.listen(0, '127.0.0.1');
    const origin = await app.getUrl();
    const post = (path: string, body: object, bearer?: string) => fetch(new URL(path, origin), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
      body: JSON.stringify(body),
    });
    const get = (path: string, bearer: string) => fetch(new URL(path, origin), {
      headers: { authorization: `Bearer ${bearer}` },
    });
    assert.equal((await get('/services', adminToken)).status, 403);
    const catalog = await get('/services', token);
    assert.equal(catalog.status, 200);
    const activeServices = await catalog.json() as { id: string }[];
    assert.ok(activeServices.some(({ id }) => id === service));
    const address = { streetAddress: '12 Test Street', suburb: 'Darwin', state: 'NT', postcode: '0800',
      latitude: -12.46, longitude: 130.84 };
    assert.equal((await post('/properties', { address })).status, 401);
    assert.equal((await post('/properties', { address }, adminToken)).status, 403);
    assert.equal((await post('/properties', { address: { ...address, postcode: '800' } }, token)).status, 400);
    assert.equal((await post('/properties', { address: { ...address, state: 'XX' } }, token)).status, 400);
    assert.equal((await post('/properties', { address: { ...address, latitude: null } }, token)).status, 400);
    const saved = await post('/properties', { label: ' Test home ', propertyType: 'UNIT', address }, token);
    assert.equal(saved.status, 201);
    assert.equal(saved.headers.get('cache-control'), 'no-store');
    const { id: property } = await saved.json() as { id: string };
    const expected = { id: property, label: 'Test home', propertyType: 'UNIT', active: true,
      address: { ...address, country: 'AU' } };
    assert.deepEqual(await (await get(`/properties/${property}`, token)).json(), expected);
    assert.equal((await get(`/properties/${property}`, otherToken)).status, 404);
    const list = await (await get('/properties', token)).json() as { id: string; address: unknown }[];
    assert.deepEqual(list.map(({ id }) => id).sort(), [missingCoordinates, property].sort());
    assert.equal(list.find(({ id }) => id === missingCoordinates)?.address, null);

    const quoteRequest = { propertyId: property, selections: [{ serviceId: service, roomCount: 1 }] };
    assert.equal((await post('/booking-quotes', quoteRequest)).status, 401);
    assert.equal((await post('/booking-quotes', quoteRequest, expiredToken)).status, 401);
    assert.equal((await post('/booking-quotes', quoteRequest, adminToken)).status, 403);
    assert.equal((await post('/booking-quotes', quoteRequest, otherToken)).status, 404);
    assert.equal((await post('/booking-quotes', { ...quoteRequest, propertyId: missingCoordinates }, token)).status, 404);
    assert.equal((await post('/booking-quotes', { ...quoteRequest, selections: [] }, token)).status, 400);
    const issued = await post('/booking-quotes', quoteRequest, token);
    assert.equal(issued.status, 201);
    assert.equal(issued.headers.get('cache-control'), 'no-store');
    const quote = await issued.json() as { id: string; maximumTotalCents: number; expiresAtMs: number };
    assert.equal(quote.maximumTotalCents, 55);

    const expiring = await post('/booking-quotes', quoteRequest, token);
    assert.equal(expiring.status, 201);
    const { id: expiredQuoteId } = await expiring.json() as { id: string };
    await pool.query("UPDATE booking_quotes SET expires_at = now() - interval '1 second' WHERE id = $1", [expiredQuoteId]);
    assert.equal((await post('/bookings', { propertyId: property, quoteId: expiredQuoteId }, token)).status, 409);

    await pool.query('UPDATE services SET active = false, base_price_cents = 100 WHERE id = $1', [service]);
    assert.equal((await post('/booking-quotes', quoteRequest, token)).status, 400);
    const updatedCatalog = await (await get('/services', token)).json() as { id: string }[];
    assert.ok(!updatedCatalog.some(({ id }) => id === service));

    const bookingRequest = { propertyId: property, quoteId: quote.id };
    assert.equal((await post('/bookings', bookingRequest, otherToken)).status, 404);
    assert.equal((await post('/bookings', { ...bookingRequest, propertyId: otherProperty }, token)).status, 400);
    const requests = await Promise.all(Array.from({ length: 8 }, () => post('/bookings', bookingRequest, token)));
    assert.deepEqual(requests.map((response) => response.status).sort(), [201, 409, 409, 409, 409, 409, 409, 409]);
    const success = requests.find((response) => response.status === 201);
    assert.ok(success);
    const receipt = await success.json() as { id: string; quote: unknown };
    const receiptPath = `/bookings/by-quote/${quote.id}`;
    assert.deepEqual(await (await get(receiptPath, token)).json(), receipt);
    assert.equal((await get(receiptPath, otherToken)).status, 404);
    assert.deepEqual(receipt.quote, {
      lines: [{ serviceId: service, name: 'Cleaning', roomCount: 1, basePriceCents: 49, roomPriceCents: 1 }],
      servicesTotalCents: 50,
      maximumTotalCents: 55,
      pricingVersion: 1,
      currency: 'AUD',
      expiresAtMs: quote.expiresAtMs,
    });
    const { rows } = await pool.query('SELECT count(*)::int AS count FROM bookings WHERE quote_id = $1', [quote.id]);
    assert.equal(rows[0]?.count, 1);
    await assert.rejects(
      pool.query('INSERT INTO bookings (id, quote_id) VALUES ($1, $2)', [randomUUID(), quote.id]),
      { code: '23505' },
    );
  } finally {
    await app.close();
    await pool.end();
  }
});
