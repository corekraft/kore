ALTER TABLE claims ADD COLUMN reason_text text CHECK (length(reason_text) BETWEEN 1 AND 200);

ALTER TABLE claims ADD COLUMN ended_by text;

ALTER TABLE claims ADD CONSTRAINT claims_reason_text_and_ended_by_on_end_rows
    CHECK (kind = 'end' OR (reason_text IS NULL AND ended_by IS NULL));
