CREATE TABLE house_controls(
    control TEXT PRIMARY KEY CHECK(control IN ('door','breaker')),
    enabled INTEGER NOT NULL CHECK(enabled IN (0,1))
);
INSERT INTO house_controls VALUES ('door',0),('breaker',1);
CREATE TABLE control_attempts(
    control TEXT NOT NULL REFERENCES house_controls(control),
    member_id INTEGER NOT NULL REFERENCES members(id),
    failures INTEGER NOT NULL,
    expires REAL NOT NULL,
    PRIMARY KEY(control,member_id)
);
PRAGMA user_version=3;
