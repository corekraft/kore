CREATE TABLE wayfinder_changes (
    version bigint PRIMARY KEY CHECK (version > 0),
    kind text NOT NULL CHECK (length(kind) > 0),
    body jsonb NOT NULL,
    caller text NOT NULL CHECK (length(caller) > 0),
    recorded_at text NOT NULL
);
