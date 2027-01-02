CREATE TABLE IF NOT EXISTS wayfinder_graph (
    singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    version BIGINT NOT NULL,
    body TEXT NOT NULL
);
