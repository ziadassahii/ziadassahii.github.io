-- Ask Me Anything — D1 schema (run once: wrangler d1 execute ziad-ask --file=schema.sql --remote)
CREATE TABLE IF NOT EXISTS questions (
  id          TEXT PRIMARY KEY,
  question    TEXT NOT NULL,
  asker       TEXT DEFAULT '',
  lang        TEXT DEFAULT 'en',
  page        TEXT DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'pending',   -- pending | posted | expired
  answer      TEXT DEFAULT '',
  answer_url  TEXT DEFAULT '',
  tweet_id    TEXT DEFAULT '',
  ip_hash     TEXT DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  answered_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_questions_status_created ON questions (status, created_at DESC);
