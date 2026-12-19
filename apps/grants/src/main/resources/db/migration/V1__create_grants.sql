CREATE TABLE grant_requests (
    id TEXT PRIMARY KEY,
    idempotency_key TEXT UNIQUE,
    caller TEXT NOT NULL,
    provider TEXT NOT NULL,
    component TEXT NOT NULL,
    scopes TEXT[] NOT NULL,
    state TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    version INTEGER NOT NULL,
    sent_channels TEXT[] NOT NULL
);

CREATE TABLE grants (
    id TEXT PRIMARY KEY,
    caller TEXT NOT NULL,
    provider TEXT NOT NULL,
    component TEXT NOT NULL,
    scopes TEXT[] NOT NULL,
    granted_at TIMESTAMPTZ NOT NULL,
    decided_by TEXT,
    reason TEXT,
    revoked_at TIMESTAMPTZ,
    revoke_reason TEXT
);
