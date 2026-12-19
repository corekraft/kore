CREATE TABLE holds (
    scope text PRIMARY KEY,
    standing boolean NOT NULL,
    since timestamptz NOT NULL,
    source_url text NOT NULL,
    checked_at timestamptz NOT NULL,
    CONSTRAINT holds_scope_known CHECK (scope IN ('all'))
);

CREATE TABLE hold_ceilings (
    since timestamptz NOT NULL,
    app text NOT NULL,
    flag text NOT NULL,
    ceiling integer NOT NULL,
    PRIMARY KEY (since, app, flag),
    FOREIGN KEY (app, flag) REFERENCES flags (app, flag),
    CONSTRAINT hold_ceilings_not_negative CHECK (ceiling >= 0)
);
