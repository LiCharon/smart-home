ALTER TABLE devices ADD COLUMN hold_pinned INTEGER NOT NULL DEFAULT 0 CHECK(hold_pinned IN (0,1));
PRAGMA user_version=4;
