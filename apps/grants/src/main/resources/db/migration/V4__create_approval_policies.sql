CREATE TABLE approval_policies (
    provider TEXT NOT NULL,
    service TEXT NOT NULL,
    policy TEXT NOT NULL CHECK (policy IN ('APPROVE', 'REVIEW', 'REFUSE')),
    version INTEGER NOT NULL CHECK (version >= 1),
    PRIMARY KEY (provider, service)
);
