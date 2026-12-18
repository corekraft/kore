ALTER TABLE stage_records DROP CONSTRAINT IF EXISTS stage_records_stage_known;

ALTER TABLE stage_records DROP CONSTRAINT IF EXISTS stage_records_verdict_known;

ALTER TABLE stage_records DROP CONSTRAINT IF EXISTS stage_records_counts_in_range;

ALTER TABLE stage_records DROP CONSTRAINT IF EXISTS stage_records_source_known;
