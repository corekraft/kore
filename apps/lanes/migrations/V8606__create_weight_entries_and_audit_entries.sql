CREATE TABLE weight_entries (
    row_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product text NOT NULL CHECK (length(product) > 0),
    weight bigint NOT NULL CHECK (weight >= 0),
    reason text NOT NULL,
    entry_key text,
    version bigint CHECK (version >= 0),
    changed boolean NOT NULL,
    caller text
);

CREATE INDEX weight_entries_product ON weight_entries (product);

CREATE INDEX weight_entries_key ON weight_entries (entry_key);

CREATE UNIQUE INDEX weight_entries_product_version_changed ON weight_entries (product, version) WHERE changed;

CREATE TABLE audit_entries (
    row_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    caller text NOT NULL,
    subject text NOT NULL CHECK (length(subject) > 0),
    recorded_at timestamptz NOT NULL,
    before_value text NOT NULL,
    after_value text NOT NULL,
    reason text NOT NULL,
    entry_key text NOT NULL
);

CREATE INDEX audit_entries_subject ON audit_entries (subject);
