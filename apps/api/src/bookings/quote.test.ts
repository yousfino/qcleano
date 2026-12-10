import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertQuoteUsable, priceQuote, QuoteError } from './quote.js';

const nowMs = Date.UTC(2026, 11, 10);
const service = { id: 'clean', name: 'Cleaning', active: true, roomPriceCents: 1, basePriceCents: 49 };
const addon = { id: 'oven', name: 'Oven', active: true, roomPriceCents: 0, basePriceCents: 250 };
const input = {
  customerId: 'customer',
  propertyId: 'property',
  nowMs,
  selections: [{ serviceId: service.id, roomCount: 1 }],
  services: new Map([[service.id, service], [addon.id, addon]]),
  pricing: { version: 1, maximumTravelFeeCents: 0, roundingCents: 1 as const },
};
const errorCode = (code: string) => (error: unknown) => error instanceof QuoteError && error.code === code;

test('adds base, per-room and flat add-on prices in AUD cents', () => {
  const quote = priceQuote({
    ...input,
    selections: [{ serviceId: service.id, roomCount: 3 }, { serviceId: addon.id, roomCount: 0 }],
    pricing: { ...input.pricing, maximumTravelFeeCents: 273 },
  });
  assert.equal(quote.servicesTotalCents, 302);
  assert.equal(quote.maximumTotalCents, 575);
  assert.equal(quote.currency, 'AUD');
});

test('applies half-up rounding to the total including the maximum travel fee', () => {
  for (const [step, cap, expected] of [[1, 3, 53], [5, 3, 55], [10, 5, 60], [100, 100, 200]] as const) {
    assert.equal(priceQuote({
      ...input, pricing: { ...input.pricing, maximumTravelFeeCents: cap, roundingCents: step },
    }).maximumTotalCents, expected);
  }
});

test('prices new quotes from the current catalog and preserves the previous snapshot', () => {
  const revised = { ...service };
  const services = new Map([[revised.id, revised]]);
  const original = priceQuote({ ...input, services });
  revised.basePriceCents = 100;
  revised.name = 'Updated';
  const newer = priceQuote({ ...input, services, pricing: { ...input.pricing, version: 2 } });
  assert.equal(newer.maximumTotalCents, 101);
  assert.equal(newer.pricingVersion, 2);
  assert.equal(original.maximumTotalCents, 50);
  assert.equal(original.pricingVersion, 1);
  assert.equal(original.lines[0]?.name, 'Cleaning');
  assert.equal(original.lines[0]?.basePriceCents, 49);
  assert.ok(Object.isFrozen(original.lines[0]));
  revised.active = false;
  assert.throws(() => priceQuote({ ...input, services }), errorCode('inactive_service'));
  assert.doesNotThrow(() => assertQuoteUsable(original, { ...input, alreadyUsed: false }));
});

test('accepts zero rooms and rejects invalid room counts and selections', () => {
  const withCount = (roomCount: number) => ({
    ...input, selections: [{ serviceId: service.id, roomCount }],
  });
  assert.equal(priceQuote(withCount(0)).maximumTotalCents, 49);
  for (const count of [-1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => priceQuote(withCount(count)), errorCode('invalid_room_count'));
  }
  assert.throws(() => priceQuote(withCount(Number.MAX_SAFE_INTEGER)), errorCode('price_out_of_range'));
  assert.throws(() => priceQuote({ ...input, selections: [] }), errorCode('empty_selection'));
  assert.throws(() => priceQuote({ ...input, services: new Map() }), errorCode('unknown_service'));
});

test('validates the pricing configuration and enforces the legacy decimal range', () => {
  const quoteAtCap = priceQuote({
    ...input, pricing: { ...input.pricing, maximumTravelFeeCents: 9_999_999_949 },
  });
  assert.equal(quoteAtCap.maximumTotalCents, 9_999_999_999);
  assert.throws(() => priceQuote({
    ...input, pricing: { ...input.pricing, maximumTravelFeeCents: 9_999_999_950 },
  }), errorCode('price_out_of_range'));
  assert.throws(() => priceQuote({
    ...input, pricing: { ...input.pricing, maximumTravelFeeCents: -1 },
  }), errorCode('invalid_pricing'));
});

test('restricts quote reuse to its original customer, property and expiry window', () => {
  const quote = priceQuote(input);
  const context = { ...input, alreadyUsed: false };
  assert.equal(quote.expiresAtMs, nowMs + 30 * 60 * 1000);
  assert.doesNotThrow(() => assertQuoteUsable(quote, { ...context, nowMs: quote.expiresAtMs - 1 }));
  assert.throws(() => assertQuoteUsable(quote, { ...context, nowMs: quote.expiresAtMs }), errorCode('quote_expired'));
  assert.throws(() => assertQuoteUsable(quote, { ...context, alreadyUsed: true }), errorCode('quote_already_used'));
  assert.throws(() => assertQuoteUsable(quote, { ...context, propertyId: 'other' }), errorCode('quote_property_mismatch'));
  assert.throws(() => assertQuoteUsable(quote, { ...context, customerId: 'other' }), errorCode('quote_not_found'));
});
