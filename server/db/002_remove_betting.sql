-- Suppression du système de paris, du portefeuille et du bar.
DROP TABLE IF EXISTS wallet_transactions;
DROP TABLE IF EXISTS bets;
DROP TABLE IF EXISTS market_proposals;
-- Les rôles parieur et barman n'existent plus : leurs comptes deviennent des comptes participant.
UPDATE app_users SET role = 'participant' WHERE role IN ('parieur', 'barman');
