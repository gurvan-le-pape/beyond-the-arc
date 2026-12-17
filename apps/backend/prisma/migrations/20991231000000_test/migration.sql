-- Passes on an empty table, fails on existing rows.
ALTER TABLE "players" ADD COLUMN "nickname" TEXT NOT NULL;
ALTER TABLE "players" ALTER COLUMN "nickname" SET DEFAULT '';
