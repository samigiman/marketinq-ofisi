-- İş birjası (Cloudflare D1). Bir dəfə: npx wrangler d1 execute birja --remote --file=birja/schema.sql
CREATE TABLE IF NOT EXISTS offices (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS candidates (
  id TEXT PRIMARY KEY, office TEXT NOT NULL, cv TEXT NOT NULL, created INTEGER NOT NULL,
  claimed_by TEXT, claimed_at INTEGER
);
CREATE INDEX IF NOT EXISTS candidates_open ON candidates (claimed_by, created);
CREATE INDEX IF NOT EXISTS candidates_office ON candidates (office);
CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, n INTEGER NOT NULL, reset INTEGER NOT NULL);
