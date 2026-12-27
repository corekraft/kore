CREATE SEQUENCE worker_identity_generation START WITH 1;

ALTER TABLE worker_identities ADD COLUMN issued_by_generation BIGINT NOT NULL DEFAULT 0;
