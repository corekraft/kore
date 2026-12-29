ALTER TABLE claims ADD COLUMN holder text;

ALTER TABLE claim_requests ADD COLUMN holder text;

ALTER TABLE claim_requests DROP CONSTRAINT claim_requests_refusal_check;

ALTER TABLE claim_requests ADD CONSTRAINT claim_requests_refusal_check
    CHECK (refusal IS NULL OR refusal IN ('leaf-already-claimed', 'sandbox-held-by-another'));
