CREATE TABLE members(
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin','member','guest')),
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
);

DROP TABLE sessions;
CREATE TABLE sessions(
    token TEXT PRIMARY KEY,
    expires REAL NOT NULL,
    member_id INTEGER NOT NULL REFERENCES members(id)
);
CREATE INDEX sessions_member ON sessions(member_id);

ALTER TABLE commands ADD COLUMN member_id INTEGER REFERENCES members(id);
ALTER TABLE scene_runs ADD COLUMN member_id INTEGER REFERENCES members(id);
CREATE TABLE audit_log(
    id INTEGER PRIMARY KEY,
    member_id INTEGER NOT NULL REFERENCES members(id),
    method TEXT NOT NULL,
    path TEXT NOT NULL,
    status INTEGER,
    time REAL NOT NULL
);
CREATE TABLE configuration_overrides(
    kind TEXT NOT NULL,
    id TEXT NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY(kind,id)
);
PRAGMA user_version=2;
