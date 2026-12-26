ALTER TABLE automation_rules ADD COLUMN away INTEGER NOT NULL DEFAULT 0 CHECK(away IN (0,1));
PRAGMA user_version=5;
