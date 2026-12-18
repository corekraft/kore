DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_dml') THEN
        GRANT SELECT, INSERT ON changes, stage_records TO app_dml;
        GRANT SELECT, INSERT, UPDATE ON flags TO app_dml;
        GRANT SELECT, INSERT, UPDATE, DELETE ON audiences TO app_dml;
        GRANT SELECT, INSERT, UPDATE ON holds, hold_all_periods TO app_dml;
        GRANT SELECT, INSERT ON hold_ceilings TO app_dml;
    ELSE
        RAISE NOTICE 'The role app_dml does not exist. The grants of changes, stage_records, flags, audiences, holds, hold_ceilings and hold_all_periods to app_dml are skipped.';
    END IF;
END
$$;
