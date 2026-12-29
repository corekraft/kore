CREATE TABLE worker_identities (
    id TEXT PRIMARY KEY,
    sandbox_id TEXT NOT NULL UNIQUE,
    suborg TEXT NOT NULL,
    product TEXT NOT NULL,
    lane TEXT NOT NULL,
    idea TEXT NOT NULL,
    requested_by TEXT NOT NULL,
    role TEXT,
    egress TEXT[] NOT NULL,
    secrets TEXT[] NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    issued_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ
);
