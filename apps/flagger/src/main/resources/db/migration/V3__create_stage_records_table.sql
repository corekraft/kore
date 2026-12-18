CREATE TABLE stage_records (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    app text NOT NULL,
    flag text NOT NULL,
    stage integer NOT NULL,
    digest text NOT NULL,
    verdict text NOT NULL,
    treated_users integer NOT NULL,
    treated_bad_users integer NOT NULL,
    control_users integer NOT NULL,
    control_bad_users integer NOT NULL,
    recorded_at timestamptz NOT NULL,
    FOREIGN KEY (app, flag) REFERENCES flags (app, flag),
    CONSTRAINT stage_records_stage_known CHECK (stage >= 0),
    CONSTRAINT stage_records_verdict_known CHECK (verdict IN ('confirmed', 'refuted', 'inconclusive')),
    CONSTRAINT stage_records_counts_in_range CHECK (
        treated_users >= 0
        AND treated_bad_users BETWEEN 0 AND treated_users
        AND control_users >= 0
        AND control_bad_users BETWEEN 0 AND control_users
    )
);

CREATE INDEX stage_records_by_flag ON stage_records (app, flag, id);

CREATE FUNCTION refuse_append_only_edit() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '% only accepts inserts: % is refused. Insert a new row to record a change.', TG_TABLE_NAME, TG_OP USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER stage_records_refuse_row_edit
    BEFORE UPDATE OR DELETE ON stage_records
    FOR EACH ROW EXECUTE FUNCTION refuse_append_only_edit();

CREATE TRIGGER stage_records_refuse_truncate
    BEFORE TRUNCATE ON stage_records
    FOR EACH STATEMENT EXECUTE FUNCTION refuse_append_only_edit();
