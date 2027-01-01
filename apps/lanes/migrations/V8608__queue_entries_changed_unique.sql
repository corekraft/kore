DO $$
DECLARE
    clash record;
BEGIN
    SELECT product, version INTO clash
    FROM queue_entries
    WHERE changed AND version IS NOT NULL
    GROUP BY product, version
    HAVING count(*) > 1
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'queue_entries holds two changed rows for product % at version %. This migration deletes no row and stops here. Remove the extra changed row by hand, then migrate again.', clash.product, clash.version;
    END IF;
END $$;

CREATE UNIQUE INDEX queue_entries_product_version_changed ON queue_entries (product, version) WHERE changed;
