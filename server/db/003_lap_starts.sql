-- Heure officielle de départ de chaque boucle (heure réelle du lancement, jamais théorique).
CREATE TABLE IF NOT EXISTS lap_starts (
  lap INTEGER PRIMARY KEY CHECK (lap BETWEEN 1 AND 10),
  started_at TEXT NOT NULL
);
INSERT OR IGNORE INTO lap_starts (lap, started_at)
  SELECT lap, MIN(official_start_at) FROM passages WHERE point = 'Départ' AND official_start_at IS NOT NULL GROUP BY lap;
INSERT OR REPLACE INTO lap_starts (lap, started_at)
  SELECT current_lap, lap_started_at FROM event_config WHERE id = 1 AND lap_started_at IS NOT NULL;
