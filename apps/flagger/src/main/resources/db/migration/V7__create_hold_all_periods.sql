CREATE TABLE hold_all_periods (
    since timestamptz PRIMARY KEY,
    ended_at timestamptz,
    source_url text NOT NULL,
    CONSTRAINT hold_all_periods_end_not_before_start CHECK (ended_at IS NULL OR ended_at >= since)
);

CREATE UNIQUE INDEX hold_all_periods_one_open ON hold_all_periods ((true)) WHERE ended_at IS NULL;
