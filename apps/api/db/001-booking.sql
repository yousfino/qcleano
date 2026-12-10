CREATE TABLE accounts (
  id uuid PRIMARY KEY,
  role text NOT NULL CHECK (role IN ('customer', 'admin', 'cleaner'))
);

CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
  account_id uuid NOT NULL REFERENCES accounts,
  expires_at timestamptz NOT NULL
);

CREATE TABLE properties (
  id uuid PRIMARY KEY,
  customer_id uuid NOT NULL REFERENCES accounts,
  active boolean NOT NULL DEFAULT true,
  latitude numeric CHECK (latitude BETWEEN -90 AND 90),
  longitude numeric CHECK (longitude BETWEEN -180 AND 180),
  UNIQUE (id, customer_id)
);

CREATE TABLE services (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  active boolean NOT NULL DEFAULT true,
  room_price_cents bigint NOT NULL CHECK (room_price_cents BETWEEN 0 AND 9999999999),
  base_price_cents bigint NOT NULL CHECK (base_price_cents BETWEEN 0 AND 9999999999)
);

CREATE TABLE pricing (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  version integer NOT NULL CHECK (version > 0),
  maximum_travel_fee_cents bigint NOT NULL CHECK (maximum_travel_fee_cents BETWEEN 0 AND 9999999999),
  rounding_cents integer NOT NULL CHECK (rounding_cents IN (1, 5, 10, 100))
);

CREATE TABLE booking_quotes (
  id uuid PRIMARY KEY,
  property_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  service_snapshot jsonb NOT NULL CHECK (jsonb_typeof(service_snapshot) = 'array'),
  services_total_cents bigint NOT NULL CHECK (services_total_cents BETWEEN 0 AND 9999999999),
  maximum_total_cents bigint NOT NULL CHECK (maximum_total_cents BETWEEN 0 AND 9999999999),
  pricing_version integer NOT NULL CHECK (pricing_version > 0),
  currency text NOT NULL CHECK (currency = 'AUD'),
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (property_id, customer_id) REFERENCES properties (id, customer_id)
);

CREATE TABLE bookings (
  id uuid PRIMARY KEY,
  quote_id uuid NOT NULL UNIQUE REFERENCES booking_quotes,
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
