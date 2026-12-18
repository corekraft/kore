ALTER TABLE stage_records ADD COLUMN source text NOT NULL;

ALTER TABLE stage_records ADD COLUMN reference text NOT NULL;

ALTER TABLE stage_records ADD CONSTRAINT stage_records_source_known CHECK (
    source IN ('live-run', 'owner-waiver', 'platform-window')
);
