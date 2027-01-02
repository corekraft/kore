CREATE TABLE wayfinder_change_keys (
    change_key text PRIMARY KEY CHECK (length(change_key) > 0),
    version bigint NOT NULL UNIQUE REFERENCES wayfinder_changes (version),
    body_hash text NOT NULL CHECK (length(body_hash) = 64)
);
