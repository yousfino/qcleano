const maxMoneyCents = 9_999_999_999n;
const quoteLifetimeMs = 30 * 60 * 1000;

export interface Service {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
  readonly roomPriceCents: number;
  readonly basePriceCents: number;
}

export interface Selection {
  readonly serviceId: string;
  readonly roomCount: number;
}

export interface Pricing {
  readonly version: number;
  readonly maximumTravelFeeCents: number;
  readonly roundingCents: 1 | 5 | 10 | 100;
}

interface QuoteLine extends Selection {
  readonly name: string;
  readonly roomPriceCents: number;
  readonly basePriceCents: number;
}

type QuoteErrorCode =
  | 'empty_selection'
  | 'invalid_room_count'
  | 'unknown_service'
  | 'inactive_service'
  | 'invalid_pricing'
  | 'price_out_of_range'
  | 'quote_not_found'
  | 'quote_expired'
  | 'quote_already_used'
  | 'quote_property_mismatch';

export class QuoteError extends Error {
  constructor(readonly code: QuoteErrorCode) {
    super(code);
    this.name = 'QuoteError';
  }
}

export interface Quote {
  readonly customerId: string;
  readonly propertyId: string;
  readonly lines: readonly QuoteLine[];
  readonly servicesTotalCents: number;
  readonly maximumTotalCents: number;
  readonly pricingVersion: number;
  readonly currency: 'AUD';
  readonly expiresAtMs: number;
}

function readCents(value: number): bigint {
  if (!Number.isSafeInteger(value) || value < 0 || BigInt(value) > maxMoneyCents) {
    throw new QuoteError('invalid_pricing');
  }
  return BigInt(value);
}

function toCents(value: bigint): number {
  if (value > maxMoneyCents) throw new QuoteError('price_out_of_range');
  return Number(value);
}

export function priceQuote(input: {
  customerId: string;
  propertyId: string;
  selections: readonly Selection[];
  services: ReadonlyMap<string, Service>;
  pricing: Pricing;
  nowMs: number;
}): Quote {
  if (input.selections.length === 0) throw new QuoteError('empty_selection');
  const { pricing } = input;
  if (!Number.isSafeInteger(pricing.version) || pricing.version < 1 ||
      ![1, 5, 10, 100].includes(pricing.roundingCents)) {
    throw new QuoteError('invalid_pricing');
  }

  let servicesTotal = 0n;
  const lines = input.selections.map(({ serviceId, roomCount }) => {
    if (!Number.isSafeInteger(roomCount) || roomCount < 0) {
      throw new QuoteError('invalid_room_count');
    }
    const service = input.services.get(serviceId);
    if (!service) throw new QuoteError('unknown_service');
    if (!service.active) throw new QuoteError('inactive_service');
    servicesTotal += readCents(service.roomPriceCents) * BigInt(roomCount) +
      readCents(service.basePriceCents);
    return Object.freeze({
      serviceId,
      name: service.name,
      roomCount,
      roomPriceCents: service.roomPriceCents,
      basePriceCents: service.basePriceCents,
    });
  });

  const unroundedMaximum = servicesTotal + readCents(pricing.maximumTravelFeeCents);
  const step = BigInt(pricing.roundingCents);
  const maximumTotal = ((unroundedMaximum + step / 2n) / step) * step;

  return Object.freeze({
    customerId: input.customerId,
    propertyId: input.propertyId,
    lines: Object.freeze(lines),
    servicesTotalCents: toCents(servicesTotal),
    maximumTotalCents: toCents(maximumTotal),
    pricingVersion: pricing.version,
    currency: 'AUD',
    expiresAtMs: input.nowMs + quoteLifetimeMs,
  });
}

export function assertQuoteUsable(quote: Quote | undefined, context: {
  customerId: string;
  propertyId: string;
  nowMs: number;
  alreadyUsed: boolean;
}): asserts quote is Quote {
  if (!quote || quote.customerId !== context.customerId) {
    throw new QuoteError('quote_not_found');
  }
  if (quote.expiresAtMs <= context.nowMs) throw new QuoteError('quote_expired');
  if (context.alreadyUsed) throw new QuoteError('quote_already_used');
  if (quote.propertyId !== context.propertyId) throw new QuoteError('quote_property_mismatch');
}
