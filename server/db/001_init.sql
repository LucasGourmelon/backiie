CREATE TABLE IF NOT EXISTS app_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  email TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('organisateur','chrono','barman','parieur','participant')),
  initial_tokens INTEGER NOT NULL DEFAULT 100 CHECK (initial_tokens >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS event_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL DEFAULT 'BACK''IIE',
  event_date TEXT NOT NULL,
  start_time TEXT NOT NULL DEFAULT '18:00',
  location TEXT NOT NULL DEFAULT 'ENSIIE',
  distance_km REAL NOT NULL DEFAULT 6.7 CHECK (distance_km > 0),
  max_laps INTEGER NOT NULL DEFAULT 10 CHECK (max_laps BETWEEN 1 AND 10),
  interval_minutes INTEGER NOT NULL DEFAULT 60 CHECK (interval_minutes > 0),
  team_min INTEGER NOT NULL DEFAULT 2 CHECK (team_min >= 2),
  team_max INTEGER NOT NULL DEFAULT 3 CHECK (team_max <= 3),
  odds_margin REAL NOT NULL DEFAULT 8 CHECK (odds_margin BETWEEN 0 AND 50),
  drink_cost INTEGER NOT NULL DEFAULT 25 CHECK (drink_cost >= 0),
  current_lap INTEGER NOT NULL DEFAULT 1 CHECK (current_lap BETWEEN 1 AND 10),
  lap_started_at TEXT,
  bets_open INTEGER NOT NULL DEFAULT 1,
  finished INTEGER NOT NULL DEFAULT 0,
  demo_mode INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (team_max >= team_min)
);
INSERT OR IGNORE INTO event_config (id, event_date) VALUES (1, date('now'));

CREATE TABLE IF NOT EXISTS runners (
  id TEXT PRIMARY KEY,
  bib TEXT NOT NULL UNIQUE CHECK (length(bib) BETWEEN 1 AND 12),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 100),
  participation TEXT NOT NULL CHECK (participation IN ('solo','team')),
  team_name TEXT CHECK (team_name IS NULL OR length(team_name) <= 80),
  status TEXT NOT NULL DEFAULT 'En course' CHECK (status IN ('En course','DNF','Disqualifié')),
  target_laps INTEGER NOT NULL DEFAULT 1 CHECK (target_laps BETWEEN 1 AND 10),
  experience INTEGER CHECK (experience IS NULL OR experience BETWEEN 1 AND 5),
  distance_km REAL CHECK (distance_km IS NULL OR distance_km >= 0),
  expected_lap_minutes REAL CHECK (expected_lap_minutes IS NULL OR expected_lap_minutes > 0),
  profile_complete INTEGER NOT NULL DEFAULT 0,
  profile_completed_at TEXT,
  dnf_lap INTEGER,
  frozen_laps INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK ((participation = 'solo' AND team_name IS NULL) OR (participation = 'team' AND team_name IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS runner_accounts (
  runner_id TEXT PRIMARY KEY REFERENCES runners(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL UNIQUE REFERENCES app_users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS passages (
  id TEXT PRIMARY KEY,
  runner_id TEXT NOT NULL REFERENCES runners(id) ON DELETE CASCADE,
  lap INTEGER NOT NULL CHECK (lap BETWEEN 1 AND 10),
  point TEXT NOT NULL CHECK (point IN ('Départ','Arrivée')),
  occurred_at TEXT NOT NULL,
  official_start_at TEXT,
  created_by TEXT REFERENCES app_users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  challenge_success INTEGER CHECK (challenge_success IS NULL OR challenge_success IN (0,1)),
  corrected_at TEXT,
  corrected_by TEXT REFERENCES app_users(id),
  correction_note TEXT,
  CHECK (point <> 'Arrivée' OR challenge_success IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_passages_runner ON passages (runner_id, lap, point, occurred_at);
CREATE INDEX IF NOT EXISTS idx_passages_created ON passages (created_at);

CREATE TABLE IF NOT EXISTS lap_challenges (
  lap INTEGER PRIMARY KEY CHECK (lap BETWEEN 1 AND 10),
  description TEXT NOT NULL CHECK (length(description) BETWEEN 1 AND 200)
);

CREATE TABLE IF NOT EXISTS market_proposals (
  id TEXT PRIMARY KEY,
  proposer_id TEXT NOT NULL REFERENCES app_users(id),
  question TEXT NOT NULL,
  options TEXT NOT NULL CHECK (json_valid(options)),
  lap INTEGER NOT NULL CHECK (lap BETWEEN 1 AND 10),
  odds REAL CHECK (odds IS NULL OR odds >= 1),
  result_json TEXT CHECK (result_json IS NULL OR json_valid(result_json)),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','closed')),
  approved_by TEXT REFERENCES app_users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS bets (
  id TEXT PRIMARY KEY,
  bettor_id TEXT NOT NULL REFERENCES app_users(id),
  market TEXT NOT NULL CHECK (market IN ('first','last','place','before','duel','time','custom')),
  lap INTEGER NOT NULL CHECK (lap BETWEEN 1 AND 10),
  runner1_id TEXT REFERENCES runners(id),
  runner2_id TEXT REFERENCES runners(id),
  proposal_id TEXT REFERENCES market_proposals(id),
  prediction_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(prediction_json)),
  stake INTEGER NOT NULL CHECK (stake > 0),
  probability REAL NOT NULL CHECK (probability > 0 AND probability <= 1),
  odds REAL NOT NULL CHECK (odds >= 1),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','won','lost','refunded')),
  payout INTEGER NOT NULL DEFAULT 0 CHECK (payout >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  settled_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_bets_lap_status ON bets (lap, status);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES app_users(id),
  amount INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('initial','bet','win','refund','bar','adjustment')),
  description TEXT NOT NULL DEFAULT '',
  related_bet_id TEXT REFERENCES bets(id),
  actor_id TEXT REFERENCES app_users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_wallet_user ON wallet_transactions (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  before_json TEXT CHECK (before_json IS NULL OR json_valid(before_json)),
  after_json TEXT CHECK (after_json IS NULL OR json_valid(after_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  sess TEXT NOT NULL,
  expire INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expire ON sessions (expire);
