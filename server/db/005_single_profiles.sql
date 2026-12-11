-- Profils types : un seul compte actif par profil (organisateur, chrono). Plus de comptes participant.
UPDATE app_users SET disabled = 1 WHERE role NOT IN ('organisateur', 'chrono');
UPDATE app_users SET disabled = 1
  WHERE role IN ('organisateur', 'chrono') AND disabled = 0
    AND rowid NOT IN (SELECT MIN(rowid) FROM app_users WHERE disabled = 0 AND role IN ('organisateur', 'chrono') GROUP BY role);
DELETE FROM sessions WHERE json_extract(sess, '$.userId') IN (SELECT id FROM app_users WHERE disabled = 1);
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_active_role ON app_users (role) WHERE disabled = 0;
