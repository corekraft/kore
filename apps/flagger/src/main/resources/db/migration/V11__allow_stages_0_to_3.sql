ALTER TABLE flags DROP CONSTRAINT flags_stage_range;

ALTER TABLE flags ADD CONSTRAINT flags_stage_range CHECK (stage BETWEEN 0 AND 3);
