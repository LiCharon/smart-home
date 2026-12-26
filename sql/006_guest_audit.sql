CREATE TABLE guest_access(
    member_id INTEGER PRIMARY KEY REFERENCES members(id),
    expires REAL,
    expired INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE guest_devices(
    member_id INTEGER NOT NULL REFERENCES guest_access(member_id) ON DELETE CASCADE,
    device TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    permission TEXT NOT NULL CHECK(permission IN ('view','control')),
    PRIMARY KEY(member_id, device)
);
ALTER TABLE devices ADD COLUMN guest_hold INTEGER REFERENCES members(id);

ALTER TABLE audit_log RENAME TO previous_audit;
CREATE TABLE audit_log(
    id INTEGER PRIMARY KEY,
    member_id INTEGER REFERENCES members(id),
    method TEXT NOT NULL,
    path TEXT NOT NULL,
    status INTEGER,
    time REAL NOT NULL,
    role TEXT,
    category TEXT NOT NULL DEFAULT '历史',
    action TEXT NOT NULL DEFAULT '',
    target TEXT NOT NULL DEFAULT '',
    reason TEXT NOT NULL DEFAULT '',
    command_id TEXT,
    run_id TEXT
);
INSERT INTO audit_log(id,member_id,method,path,status,time)
    SELECT id,member_id,method,path,status,time FROM previous_audit;
DROP TABLE previous_audit;
CREATE INDEX audit_actor ON audit_log(member_id,id);
PRAGMA user_version=6;
