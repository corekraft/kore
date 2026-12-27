CREATE SEQUENCE claim_key_seq AS bigint MINVALUE 1 MAXVALUE 9999999999 NO CYCLE;

CREATE TABLE claims (
    row_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN ('open', 'end')),
    claim_key text NOT NULL CHECK (claim_key ~ '^c-[0-9]{1,10}$'),
    leaf integer NOT NULL CHECK (leaf >= 1),
    generation integer CHECK (generation >= 1),
    sandbox text,
    role text CHECK (role IN ('worker', 'envoy', 'lane-lead')),
    reason text CHECK (reason IN ('merged', 'given-back', 'sandbox-gone')),
    request_id text CHECK (length(request_id) BETWEEN 1 AND 64),
    recorded_at timestamptz NOT NULL DEFAULT now(),
    CHECK (
        (kind = 'open' AND generation IS NOT NULL AND sandbox IS NOT NULL AND role IS NOT NULL
            AND request_id IS NOT NULL AND reason IS NULL)
        OR (kind = 'end' AND generation IS NULL AND sandbox IS NULL AND role IS NULL
            AND request_id IS NULL AND reason IS NOT NULL)
    )
);

CREATE UNIQUE INDEX claims_one_open_row_per_key ON claims (claim_key) WHERE kind = 'open';

CREATE UNIQUE INDEX claims_one_end_row_per_key ON claims (claim_key) WHERE kind = 'end';

CREATE UNIQUE INDEX claims_one_open_claim_per_leaf ON claims (leaf, generation) WHERE kind = 'open';

CREATE UNIQUE INDEX claims_one_open_row_per_request ON claims (request_id) WHERE kind = 'open';
