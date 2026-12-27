ALTER TABLE changes DROP CONSTRAINT changes_kind_known;

ALTER TABLE changes ADD CONSTRAINT changes_kind_known CHECK (
    kind IN ('declare', 'audience', 'advance', 'return', 'hold', 'release', 'import', 'retry', 'restore', 'undo')
);
