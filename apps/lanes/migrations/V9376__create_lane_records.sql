CREATE TABLE lane_records (
    row_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product text NOT NULL UNIQUE CHECK (length(product) > 0),
    brief text CHECK (length(brief) BETWEEN 1 AND 32768),
    state text CHECK (length(state) BETWEEN 1 AND 32768),
    recorded_at timestamptz NOT NULL DEFAULT now(),
    version bigint NOT NULL DEFAULT 0 CHECK (version >= 0)
);

CREATE INDEX lane_records_product ON lane_records (product);
