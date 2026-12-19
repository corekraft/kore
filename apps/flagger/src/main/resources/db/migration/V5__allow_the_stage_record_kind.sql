ALTER TABLE changes DROP CONSTRAINT changes_kind_known;

ALTER TABLE changes ADD CONSTRAINT changes_kind_known CHECK (
    kind IN ('declare', 'audience', 'advance', 'return', 'hold', 'release', 'import', 'retry', 'restore', 'undo', 'stage-record')
) NOT VALID;

ALTER TABLE changes VALIDATE CONSTRAINT changes_kind_known;
