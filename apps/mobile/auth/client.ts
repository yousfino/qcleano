export interface PropertyInput {
  label: string;
  propertyType: string;
  address: {
    streetAddress: string;
    suburb: string;
    state: string;
    postcode: string;
    latitude: number;
    longitude: number;
  };
}

export interface Property {
  id: string;
  label: string;
  propertyType: string;
  active: boolean;
  address: (Omit<PropertyInput['address'], 'latitude' | 'longitude'> & {
    latitude: number | null;
    longitude: number | null;
  }) | null;
}

export interface CatalogService {
  id: string;
  name: string;
  roomPriceCents: number;
  basePriceCents: number;
}

export interface BookingSelection {
  serviceId: string;
  roomCount: number;
}

export interface BookingQuote {
  id: string;
  lines: { name: string; roomCount: number; roomPriceCents: number; basePriceCents: number }[];
  servicesTotalCents: number;
  maximumTotalCents: number;
  expiresAtMs: number;
}

export interface BookingReceipt {
  id: string;
  quoteId: string;
  status: 'pending';
}

export interface Session {
  accessToken: string;
  expiresAt: number;
}

export class AuthError extends Error {
  readonly status: number;

  constructor(status: number) {
    super('Sign-in request failed.');
    this.status = status;
  }
}

export function apiOrigin(value: string | undefined, development: boolean): string | undefined {
  try {
    const url = new URL(value ?? '');
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return;
    if (url.protocol === 'https:' || (development && url.protocol === 'http:')) return url.origin;
  } catch {
    return undefined;
  }
}

export function readSession(value: unknown, now = Date.now()): Session | undefined {
  if (typeof value !== 'object' || value === null) return;
  const { accessToken, expiresAt } = value as Partial<Session>;
  if (typeof accessToken === 'string' && /^[A-Za-z0-9_-]{43}$/.test(accessToken) &&
      typeof expiresAt === 'number' && Number.isSafeInteger(expiresAt) && expiresAt > now) {
    return { accessToken, expiresAt };
  }
}

export function createAuthClient(origin: string, send: typeof fetch = fetch) {
  async function request(path: string, options: RequestInit = {}) {
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 15_000);
    try {
      const response = await send(new URL(path, origin).toString(), {
        ...options, signal: abort.signal, redirect: 'error',
      });
      if (!response.ok) throw new AuthError(response.status);
      if (response.status !== 204) return await response.json();
    } finally {
      clearTimeout(timeout);
    }
  }

  function post(path: string, body: object) {
    return request(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  }

  return {
    async requestCode(phone: string): Promise<number> {
      const result = await post('/auth/otp/request', { phone });
      const seconds = result?.resendAfterSeconds;
      if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 600) throw new Error('Invalid response.');
      return seconds;
    },
    async verifyCode(phone: string, code: string): Promise<Session> {
      const started = Date.now();
      const result = await post('/auth/otp/verify', { phone, code });
      const seconds = result?.expiresInSeconds;
      if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 86_400) throw new Error('Invalid response.');
      const session = readSession({ accessToken: result?.accessToken, expiresAt: started + seconds * 1000 });
      if (!session) throw new Error('Invalid session.');
      return session;
    },
    async listServices(session: Session): Promise<CatalogService[]> {
      return request('/services', { headers: { Authorization: `Bearer ${session.accessToken}` } });
    },
    async quoteBooking(session: Session, propertyId: string, selections: BookingSelection[]): Promise<BookingQuote> {
      return request('/booking-quotes', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ propertyId, selections }),
      });
    },
    async confirmBooking(session: Session, propertyId: string, quoteId: string): Promise<BookingReceipt> {
      return request('/bookings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ propertyId, quoteId }),
      });
    },
    async findBooking(session: Session, quoteId: string): Promise<BookingReceipt> {
      return request(`/bookings/by-quote/${encodeURIComponent(quoteId)}`, {
        headers: { Authorization: `Bearer ${session.accessToken}` },
      });
    },
    async listProperties(session: Session): Promise<Property[]> {
      const result = await request('/properties', { headers: { Authorization: `Bearer ${session.accessToken}` } });
      if (!Array.isArray(result)) throw new Error('Invalid property list.');
      return result;
    },
    async createProperty(session: Session, property: PropertyInput): Promise<void> {
      await request('/properties', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(property),
      });
    },
    async validate(session: Session): Promise<void> {
      await request('/auth/session', { headers: { Authorization: `Bearer ${session.accessToken}` } });
    },
    async logout(session: Session): Promise<void> {
      await request('/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${session.accessToken}` } });
    },
  };
}
