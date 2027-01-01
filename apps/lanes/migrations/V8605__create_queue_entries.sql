CREATE TABLE queue_entries (
    row_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product text NOT NULL CHECK (length(product) > 0),
    leaves text NOT NULL,
    reason text NOT NULL,
    entry_key text,
    version bigint CHECK (version >= 0),
    changed boolean NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX queue_entries_product ON queue_entries (product);

CREATE INDEX queue_entries_key ON queue_entries (entry_key);
