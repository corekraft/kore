CREATE TABLE flags (
    app text NOT NULL,
    flag text NOT NULL,
    kind text NOT NULL,
    source text NOT NULL DEFAULT 'file',
    owner text NOT NULL,
    safety_pattern text NOT NULL,
    expires_on date NOT NULL,
    digest text NOT NULL,
    stage integer NOT NULL DEFAULT 0,
    revision bigint NOT NULL DEFAULT 1,
    stage_clock_starts_at timestamptz,
    declared_at timestamptz NOT NULL,
    PRIMARY KEY (app, flag),
    CONSTRAINT flags_stage_range CHECK (stage BETWEEN 0 AND 1),
    CONSTRAINT flags_source_known CHECK (source IN ('file', 'service')),
    CONSTRAINT flags_kind_known CHECK (kind IN ('staged', 'boolean'))
);

CREATE TABLE audiences (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    app text NOT NULL,
    flag text NOT NULL,
    kind text NOT NULL DEFAULT 'user',
    subject_ref bytea NOT NULL,
    ends_at timestamptz NOT NULL,
    added_by text NOT NULL,
    added_at timestamptz NOT NULL,
    FOREIGN KEY (app, flag) REFERENCES flags (app, flag),
    CONSTRAINT audiences_kind_known CHECK (kind = 'user'),
    CONSTRAINT audiences_subject_ref_size CHECK (octet_length(subject_ref) = 32)
);

CREATE INDEX audiences_by_flag ON audiences (app, flag);

CREATE TABLE changes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    app text NOT NULL,
    flag text NOT NULL,
    kind text NOT NULL,
    at timestamptz NOT NULL,
    actor text NOT NULL,
    role text NOT NULL,
    reason text NOT NULL,
    proof jsonb,
    audience_count integer,
    from_stage integer,
    to_stage integer,
    revision_after bigint NOT NULL,
    idempotency_key text NOT NULL,
    request_hash text NOT NULL,
    response_status integer NOT NULL,
    response text NOT NULL,
    prev_hash bytea,
    row_hash bytea NOT NULL,
    CONSTRAINT changes_kind_known CHECK (kind IN ('declare', 'audience', 'advance', 'return')),
    UNIQUE (app, idempotency_key)
);

CREATE INDEX changes_by_flag ON changes (app, flag, id);
