CREATE TABLE admissions (
    sandbox_id text PRIMARY KEY CHECK (length(sandbox_id) > 0),
    latest_attempt integer NOT NULL CHECK (latest_attempt >= 1),
    refused_attempt integer CHECK (refused_attempt >= 1),
    product text,
    cpu_millis integer,
    memory_mib integer,
    lane text,
    services text[],
    state text NOT NULL CHECK (state IN ('running', 'waiting', 'released')),
    queue_order integer CHECK (queue_order >= 0),
    recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX admissions_state_queue_order ON admissions (state, queue_order) WHERE state IN ('running', 'waiting');
