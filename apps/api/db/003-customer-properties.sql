ALTER TABLE properties
  ADD COLUMN label text NOT NULL DEFAULT '' CHECK (char_length(label) <= 100),
  ADD COLUMN property_type text NOT NULL DEFAULT 'HOUSE'
    CHECK (property_type IN ('HOUSE', 'UNIT', 'TOWNHOUSE', 'APARTMENT', 'OTHER')),
  ADD COLUMN street_address text,
  ADD COLUMN suburb text,
  ADD COLUMN state text,
  ADD COLUMN postcode text,
  ADD CONSTRAINT properties_address_complete CHECK (
    (street_address IS NULL AND suburb IS NULL AND state IS NULL AND postcode IS NULL)
    OR (
      street_address IS NOT NULL AND suburb IS NOT NULL AND state IS NOT NULL AND postcode IS NOT NULL
      AND char_length(btrim(street_address)) BETWEEN 1 AND 255
      AND char_length(btrim(suburb)) BETWEEN 1 AND 120
      AND state IN ('ACT', 'NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA')
      AND postcode ~ '^[0-9]{4}$'
    )
  );

CREATE INDEX properties_customer_id_idx ON properties (customer_id, id);
