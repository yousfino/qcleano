import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Pool } from 'pg';
import { BookingController } from '../bookings/booking.controller.js';
import { BookingDatabase } from '../bookings/database.js';
import { BookingService } from '../bookings/booking.service.js';
import { CustomerAuthController } from './customer-auth.controller.js';
import { CustomerAuthService } from './customer-auth.service.js';
import { sessionTokenHash } from './session-token.js';
import { SmsDelivery } from './sms.js';

test('SMS sign-in issues a single usable session, enforces limits and supports logout', async () => {
  assert.ok(process.env.DATABASE_URL);
  assert.match(new URL(process.env.DATABASE_URL).pathname, /_test$/);
  const previous = process.env.CUSTOMER_OTP_HMAC_KEY;
  process.env.CUSTOMER_OTP_HMAC_KEY = randomBytes(32).toString('hex');
  const sent = new Map<string, string>();
  let failDelivery = false;

  @Module({
    controllers: [CustomerAuthController, BookingController],
    providers: [CustomerAuthService, BookingDatabase, BookingService, {
      provide: SmsDelivery,
      useValue: {
        assertConfigured() {},
        async sendCode(phone: string, code: string) {
          if (failDelivery) throw new Error('Simulated delivery failure');
          sent.set(phone, code);
        },
      },
    }],
  })
  class TestModule {}

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const app = await NestFactory.create(TestModule, { logger: false });
  const syntheticPhone = () => `+614${randomInt(100_000_000).toString().padStart(8, '0')}`;
  const phone = syntheticPhone();
  const lockedPhone = syntheticPhone();
  const expiredPhone = syntheticPhone();
  const failedPhone = syntheticPhone();
  const staffPhone = syntheticPhone();

  try {
    await app.listen(0, '127.0.0.1');
    const origin = await app.getUrl();
    const post = (path: string, body: object, token?: string) => fetch(new URL(path, origin), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    const request = (number: string) => post('/auth/otp/request', { phone: number });
    const verify = (number: string, code: string) => post('/auth/otp/verify', { phone: number, code });
    assert.equal((await request('123')).status, 400);

    const localPhone = `0${phone.slice(3)}`;
    const requests = await Promise.all([request(localPhone), request(phone)]);
    assert.deepEqual(requests.map((r) => r.status).sort(), [200, 429]);
    const delivered = requests.find((r) => r.ok);
    assert.ok(delivered);
    assert.deepEqual(await delivered.json(), { expiresInSeconds: 300, resendAfterSeconds: 60 });
    const code = sent.get(phone);
    assert.ok(code);
    const responses = await Promise.all([verify(phone, code), verify(localPhone, code)]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 401]);
    const signedIn = responses.find((r) => r.ok);
    assert.ok(signedIn);
    assert.equal(signedIn.headers.get('cache-control'), 'no-store');
    const { accessToken, customerId } = await signedIn.json() as { accessToken: string; customerId: string };
    assert.match(accessToken, /^[A-Za-z0-9_-]{43}$/);
    const stored = await pool.query('SELECT account_id FROM sessions WHERE token_hash = $1', [sessionTokenHash(accessToken)]);
    assert.equal(stored.rowCount, 1);
    assert.equal(stored.rows[0]?.account_id, customerId);

    const getSession = () => fetch(new URL('/auth/session', origin), {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    assert.deepEqual(await (await getSession()).json(), { customerId });
    assert.equal((await post('/booking-quotes', {}, accessToken)).status, 400);
    assert.equal((await post('/auth/logout', {}, accessToken)).status, 204);
    assert.equal((await post('/booking-quotes', {}, accessToken)).status, 401);
    assert.equal((await getSession()).status, 401);
    await pool.query("UPDATE customer_otp_challenges SET created_at = now() - interval '61 seconds' WHERE phone = $1", [phone]);
    assert.equal((await request(phone)).status, 200);
    const nextCode = sent.get(phone);
    assert.ok(nextCode);
    const nextSignIn = await verify(phone, nextCode);
    assert.equal(nextSignIn.status, 200);
    assert.equal((await nextSignIn.json() as { customerId: string }).customerId, customerId);

    assert.equal((await request(lockedPhone)).status, 200);
    const lockedCode = sent.get(lockedPhone);
    assert.ok(lockedCode);
    const wrongCode = lockedCode === '000000' ? '000001' : '000000';
    for (let attempt = 0; attempt < 5; attempt++) assert.equal((await verify(lockedPhone, wrongCode)).status, 401);
    assert.equal((await verify(lockedPhone, lockedCode)).status, 401);

    assert.equal((await request(expiredPhone)).status, 200);
    const expiredCode = sent.get(expiredPhone);
    assert.ok(expiredCode);
    await pool.query("UPDATE customer_otp_challenges SET expires_at = now() - interval '1 second' WHERE phone = $1", [expiredPhone]);
    assert.equal((await verify(expiredPhone, expiredCode)).status, 401);

    await pool.query("INSERT INTO accounts (id, role, phone) VALUES ($1, 'admin', $2)", [randomUUID(), staffPhone]);
    assert.equal((await request(staffPhone)).status, 200);
    const staffCode = sent.get(staffPhone);
    assert.ok(staffCode);
    assert.equal((await verify(staffPhone, staffCode)).status, 401);

    failDelivery = true;
    assert.equal((await request(failedPhone)).status, 503);
    assert.equal((await pool.query(
      'SELECT id FROM customer_otp_challenges WHERE phone = $1 AND retired_at IS NULL',
      [failedPhone],
    )).rowCount, 0);
  } finally {
    await app.close();
    await pool.end();
    if (previous === undefined) delete process.env.CUSTOMER_OTP_HMAC_KEY;
    else process.env.CUSTOMER_OTP_HMAC_KEY = previous;
  }
});
