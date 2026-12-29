CREATE TABLE lane_records (
    row_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product text NOT NULL UNIQUE CHECK (length(product) > 0),
    brief text CHECK (length(brief) BETWEEN 1 AND 32768),
    state text CHECK (length(state) BETWEEN 1 AND 32768),
    recorded_at timestamptz NOT NULL DEFAULT now(),
    version bigint NOT NULL DEFAULT 0 CHECK (version >= 0)
);

CREATE INDEX lane_records_product ON lane_records (product);

CREATE TABLE lane_record_requests (
    request_id text PRIMARY KEY CHECK (length(request_id) BETWEEN 1 AND 64),
    product text NOT NULL,
    brief text CHECK (length(brief) BETWEEN 1 AND 32768),
    state text CHECK (length(state) BETWEEN 1 AND 32768),
    version bigint NOT NULL CHECK (version >= 0),
    result_brief text CHECK (length(result_brief) BETWEEN 1 AND 32768),
    result_state text CHECK (length(result_state) BETWEEN 1 AND 32768),
    result_version bigint NOT NULL,
    result_recorded_at timestamptz NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT now()
);
