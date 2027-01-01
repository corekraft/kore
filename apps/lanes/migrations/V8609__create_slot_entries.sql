CREATE TABLE slot_entries (
    row_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    total bigint NOT NULL CHECK (total >= 0),
    reason text NOT NULL,
    entry_key text,
    version bigint CHECK (version >= 0),
    changed boolean NOT NULL,
    caller text
);

CREATE INDEX slot_entries_key ON slot_entries (entry_key);
