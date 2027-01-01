CREATE TABLE admissions (
    sandbox_id text PRIMARY KEY,
    attempt integer NOT NULL CHECK (attempt >= 1),
    refused_attempt integer CHECK (refused_attempt IS NULL OR refused_attempt >= 1),
    state text NOT NULL CHECK (state IN ('running', 'waiting', 'released')),
    admission_order bigint NOT NULL CHECK (admission_order >= 0),
    product text,
    cpu_millis integer CHECK (cpu_millis IS NULL OR cpu_millis >= 1),
    memory_mib integer CHECK (memory_mib IS NULL OR memory_mib >= 1),
    lane text,
    services text,
    released_at timestamptz,
    CHECK (
        (state = 'released' AND product IS NULL AND released_at IS NOT NULL)
        OR (state <> 'released' AND product IS NOT NULL AND released_at IS NULL)
    )
);
