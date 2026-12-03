ALTER TABLE platform_fee_record
  ADD COLUMN IF NOT EXISTS tariff_id UUID REFERENCES tariff_schedule(id);
ALTER TABLE platform_fee_record
  ADD COLUMN IF NOT EXISTS tariff_code VARCHAR(60);
ALTER TABLE platform_fee_record
  ADD COLUMN IF NOT EXISTS tariff_version INT;
ALTER TABLE platform_fee_record
  ADD COLUMN IF NOT EXISTS fee_source VARCHAR(30) NOT NULL DEFAULT 'LEGACY_RATE';
ALTER TABLE platform_fee_record
  ADD COLUMN IF NOT EXISTS calculation_note VARCHAR(500);

CREATE INDEX IF NOT EXISTS ix_fee_tariff ON platform_fee_record(tariff_id);
