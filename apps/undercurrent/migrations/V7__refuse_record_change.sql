CREATE OR REPLACE FUNCTION refuse_record_change() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'The record table is append-only. Insert a new record that names the one it supersedes.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS record_append_only ON record;
CREATE TRIGGER record_append_only
    BEFORE UPDATE OR DELETE ON record
    FOR EACH ROW EXECUTE FUNCTION refuse_record_change();
