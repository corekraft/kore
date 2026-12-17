ALTER TABLE audiences ADD COLUMN group_name text;

ALTER TABLE audiences DROP CONSTRAINT audiences_kind_known;

ALTER TABLE audiences ADD CONSTRAINT audiences_kind_known CHECK (kind IN ('user', 'group'));

ALTER TABLE audiences ADD CONSTRAINT audiences_group_name_for_group CHECK (
    (kind = 'user' AND group_name IS NULL) OR (kind = 'group' AND group_name IS NOT NULL)
);

CREATE UNIQUE INDEX audiences_one_row_per_group_member ON audiences (app, flag, group_name, subject_ref) WHERE kind = 'group';
