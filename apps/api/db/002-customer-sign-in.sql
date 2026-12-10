ALTER TABLE accounts ADD COLUMN phone text UNIQUE
  CHECK (phone ~ '^\+[1-9][0-9]{7,14}$');

CREATE TABLE customer_otp_challenges (
  id uuid PRIMARY KEY,
  phone text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  source_hash bytea NOT NULL CHECK (octet_length(source_hash) = 32),
  code_hash bytea NOT NULL CHECK (octet_length(code_hash) = 32),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '5 minutes'),
  retired_at timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5)
);

CREATE INDEX customer_otp_phone_created_idx ON customer_otp_challenges (phone, created_at DESC);
CREATE INDEX customer_otp_source_created_idx ON customer_otp_challenges (source_hash, created_at DESC);
CREATE INDEX customer_otp_created_idx ON customer_otp_challenges (created_at);
CREATE INDEX sessions_expiry_idx ON sessions (expires_at);
