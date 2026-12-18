ALTER TABLE flags ADD COLUMN max_percentage integer NOT NULL DEFAULT 100;

ALTER TABLE flags ADD COLUMN percentage integer;

ALTER TABLE flags ADD CONSTRAINT flags_max_percentage_range CHECK (max_percentage BETWEEN 1 AND 100);

ALTER TABLE flags ADD CONSTRAINT flags_percentage_within_maximum CHECK (
    percentage IS NULL OR percentage BETWEEN 1 AND max_percentage
);
