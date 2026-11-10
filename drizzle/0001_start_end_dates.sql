-- Adds the inclusive end date. The legacy upgrade in src/lib/adapters/db/legacyUpgrade.ts fills
-- it from duration_amount/duration_unit and then drops those columns; dropping them here would
-- lose the durations before they are converted.
ALTER TABLE `events` ADD `end` text DEFAULT '' NOT NULL;
