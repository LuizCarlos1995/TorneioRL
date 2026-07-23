CREATE TABLE IF NOT EXISTS tournaments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  session_id INT NOT NULL,
  tournament_name VARCHAR(255) NOT NULL,
  players_count INT NOT NULL,
  bracket_size INT NOT NULL,
  rounds_count INT NOT NULL,
  last_awarded_session_id INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tournament_players (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tournament_id INT NOT NULL,
  slot_index INT NOT NULL,
  name VARCHAR(255) NOT NULL DEFAULT '',
  FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  UNIQUE KEY uniq_tournament_slot (tournament_id, slot_index)
);

CREATE TABLE IF NOT EXISTS tournament_matches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tournament_id INT NOT NULL,
  round_index INT NOT NULL,
  match_index INT NOT NULL,
  winner_slot TINYINT NULL,
  score_p1 VARCHAR(2) NULL,
  score_p2 VARCHAR(2) NULL,
  FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  UNIQUE KEY uniq_tournament_match (tournament_id, round_index, match_index)
);

CREATE TABLE IF NOT EXISTS ranking_players (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name_key VARCHAR(255) NOT NULL UNIQUE,
  display_name VARCHAR(255) NOT NULL,
  points DECIMAL(6,1) NOT NULL DEFAULT 0,
  tournaments_count INT NOT NULL DEFAULT 0
);
