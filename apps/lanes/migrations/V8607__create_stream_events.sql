CREATE TABLE stream_events (
    row_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind text NOT NULL CHECK (length(kind) > 0),
    product text NOT NULL CHECK (length(product) > 0),
    recorded_at text NOT NULL,
    detail jsonb NOT NULL,
    request_key text
);

CREATE INDEX stream_events_product ON stream_events (product, row_id);

CREATE UNIQUE INDEX stream_events_request_key ON stream_events (request_key) WHERE request_key IS NOT NULL;
