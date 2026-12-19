ALTER TABLE holds DROP CONSTRAINT IF EXISTS holds_scope_known;

ALTER TABLE hold_ceilings DROP CONSTRAINT IF EXISTS hold_ceilings_not_negative;

ALTER TABLE hold_all_periods DROP CONSTRAINT IF EXISTS hold_all_periods_end_not_before_start;
