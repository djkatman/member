-- 訂正。行は消さず、取り消しは revoked_at を入れる(変更の記録を残す)。
CREATE TABLE IF NOT EXISTS correction (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  qid TEXT NOT NULL, field TEXT NOT NULL, action TEXT NOT NULL, value TEXT NOT NULL, kind TEXT NOT NULL,
  diet INTEGER NOT NULL, url TEXT NOT NULL, note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), created_by TEXT NOT NULL,
  revoked_at TEXT, revoked_by TEXT
);
