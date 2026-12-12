import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apiOrigin, AuthError, createAuthClient, readSession } from './client.ts';

const origin = 'https://api.example.com';
const accessToken = 'a'.repeat(43);

test('requires HTTPS in release builds and rejects credentials or path prefixes', () => {
  assert.equal(apiOrigin(origin, false), origin);
  assert.equal(apiOrigin('http://10.0.2.2:4000', false), undefined);
  assert.equal(apiOrigin('http://10.0.2.2:4000', true), 'http://10.0.2.2:4000');
  assert.equal(apiOrigin('https://user:pass@api.example.com', true), undefined);
  assert.equal(apiOrigin(origin + '/auth', false), undefined);
});

test('ignores expired and malformed stored sessions', () => {
  assert.equal(readSession({ accessToken, expiresAt: 500 }, 500), undefined);
  assert.equal(readSession({ accessToken: 'short', expiresAt: 501 }, 500), undefined);
  assert.deepEqual(readSession({ accessToken, expiresAt: 501 }, 500), { accessToken, expiresAt: 501 });
});

test('calls the OTP, session and logout endpoints with the expected payloads', async () => {
  const calls = [];
  const client = createAuthClient(origin, async (url, options) => {
    calls.push([new URL(url).pathname, options.method ?? 'GET', options.headers, options.body]);
    if (url.endsWith('/request')) return Response.json({ resendAfterSeconds: 60 });
    if (url.endsWith('/verify')) return Response.json({ accessToken, expiresInSeconds: 86_400 });
    if (url.endsWith('/logout')) return new Response(null, { status: 204 });
    return Response.json({ customerId: 'customer' });
  });
  assert.equal(await client.requestCode('0400000000'), 60);
  const session = await client.verifyCode('0400000000', '012345');
  await client.validate(session);
  await client.logout(session);
  const json = { 'Content-Type': 'application/json' };
  const auth = { Authorization: `Bearer ${accessToken}` };
  assert.deepEqual(calls, [
    ['/auth/otp/request', 'POST', json, '{"phone":"0400000000"}'],
    ['/auth/otp/verify', 'POST', json, '{"phone":"0400000000","code":"012345"}'],
    ['/auth/session', 'GET', auth, undefined],
    ['/auth/logout', 'POST', auth, undefined],
  ]);
});

test('preserves HTTP error status and rejects malformed successful responses', async () => {
  const rejected = createAuthClient(origin, async () => new Response(null, { status: 429 }));
  await assert.rejects(rejected.requestCode('0400000000'), (error) => error instanceof AuthError && error.status === 429);
  const malformed = createAuthClient(origin, async () => Response.json({ accessToken: 'short', expiresInSeconds: 100 }));
  await assert.rejects(malformed.verifyCode('0400000000', '000000'), /Invalid session/);
});

test('lists and creates properties with the customer session', async () => {
  const calls = [];
  const client = createAuthClient(origin, async (url, options) => {
    calls.push([new URL(url).pathname, options.method ?? 'GET', options.headers, options.body]);
    return Response.json(options.method ? { id: 'property' } : [{ id: 'property' }]);
  });
  const session = { accessToken, expiresAt: Date.now() + 1000 };
  const property = {
    label: 'Test unit', propertyType: 'UNIT',
    address: { streetAddress: '12 Test Street', suburb: 'Darwin', state: 'NT', postcode: '0800', latitude: -12.46, longitude: 130.84 },
  };
  assert.deepEqual(await client.listProperties(session), [{ id: 'property' }]);
  await client.createProperty(session, property);
  assert.deepEqual(calls, [
    ['/properties', 'GET', { Authorization: `Bearer ${accessToken}` }, undefined],
    ['/properties', 'POST', { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, JSON.stringify(property)],
  ]);
});

test('fetches the catalog and confirms a booking using the server quote ID', async () => {
  const calls = [];
  const client = createAuthClient(origin, async (url, options) => {
    const path = new URL(url).pathname;
    calls.push([path, options.method ?? 'GET', options.headers.Authorization, options.body]);
    if (path === '/services') return Response.json([{ id: 'service' }]);
    if (path === '/booking-quotes') return Response.json({ id: 'quote' });
    return Response.json({ id: 'booking', quoteId: 'quote', status: 'pending' });
  });
  const session = { accessToken, expiresAt: Date.now() + 1000 };
  assert.deepEqual(await client.listServices(session), [{ id: 'service' }]);
  const quote = await client.quoteBooking(session, 'property', [{ serviceId: 'service', roomCount: 2 }]);
  assert.equal(quote.id, 'quote');
  const receipt = await client.confirmBooking(session, 'property', quote.id);
  assert.deepEqual(await client.findBooking(session, quote.id), receipt);
  const bearer = `Bearer ${accessToken}`;
  assert.deepEqual(calls, [
    ['/services', 'GET', bearer, undefined],
    ['/booking-quotes', 'POST', bearer, '{"propertyId":"property","selections":[{"serviceId":"service","roomCount":2}]}'],
    ['/bookings', 'POST', bearer, '{"propertyId":"property","quoteId":"quote"}'],
    ['/bookings/by-quote/quote', 'GET', bearer, undefined],
  ]);
});
