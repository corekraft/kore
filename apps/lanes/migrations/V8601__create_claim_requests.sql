CREATE TABLE claim_requests (
    request_id text PRIMARY KEY CHECK (length(request_id) BETWEEN 1 AND 64),
    leaf integer NOT NULL CHECK (leaf >= 1),
    sandbox text NOT NULL,
    role text NOT NULL CHECK (role IN ('worker', 'envoy', 'lane-lead')),
    claim_key text CHECK (claim_key IS NULL OR claim_key ~ '^c-[0-9]{1,10}$'),
    refusal text CHECK (refusal IS NULL OR refusal IN ('leaf-already-claimed')),
    recorded_at timestamptz NOT NULL DEFAULT now(),
    CHECK (
        (claim_key IS NOT NULL AND refusal IS NULL)
        OR (claim_key IS NULL AND refusal IS NOT NULL)
    )
);

INSERT INTO claim_requests (request_id, leaf, sandbox, role, claim_key)
SELECT request_id, leaf, sandbox, role, claim_key
FROM claims
WHERE kind = 'open' AND request_id IS NOT NULL;
