-- ============================================================================
-- SKEMA BASIS DATA GAMEVAULT (MariaDB / MySQL XAMPP)
-- Selaras SRS Final v1.3: 5 Tabel, 41 Atribut
-- ============================================================================
CREATE DATABASE IF NOT EXISTS gamevault
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE gamevault;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS user_sessions;
DROP TABLE IF EXISTS journals;
DROP TABLE IF EXISTS games;
DROP TABLE IF EXISTS genres;
DROP TABLE IF EXISTS users;
SET FOREIGN_KEY_CHECKS = 1;

-- 1. Tabel users (8 atribut)
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  username VARCHAR(50) NOT NULL UNIQUE,
  email VARCHAR(100) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('ADMIN', 'GAMER') NOT NULL DEFAULT 'GAMER',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Tabel genres (5 atribut)
CREATE TABLE genres (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE,
  description TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 3. Tabel games (9 atribut)
CREATE TABLE games (
  id INT AUTO_INCREMENT PRIMARY KEY,
  genre_id INT NOT NULL,
  title VARCHAR(120) NOT NULL,
  platform VARCHAR(60) NOT NULL,
  release_year INT NOT NULL CHECK (release_year >= 1970),
  developer VARCHAR(100) NOT NULL,
  synopsis TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_games_genre
    FOREIGN KEY (genre_id) REFERENCES genres(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_games_genre (genre_id)
) ENGINE=InnoDB;

-- 4. Tabel journals (11 atribut)
CREATE TABLE journals (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  game_id INT NOT NULL,
  entry_title VARCHAR(120) NOT NULL,
  review_content TEXT NOT NULL,
  rating TINYINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  play_status ENUM('PLAYING', 'COMPLETED', 'ON_HOLD', 'DROPPED') NOT NULL DEFAULT 'PLAYING',
  play_hours DECIMAL(6,1) NOT NULL DEFAULT 0.0 CHECK (play_hours >= 0),
  played_date DATE NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_journals_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_journals_game
    FOREIGN KEY (game_id) REFERENCES games(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_journals_user_status (user_id, play_status),
  INDEX idx_journals_game (game_id)
) ENGINE=InnoDB;

-- 5. Tabel user_sessions (8 atribut — khusus Opaque Refresh Token Rotation)
CREATE TABLE user_sessions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  session_family_id CHAR(36) NOT NULL,
  refresh_token_hash CHAR(64) NOT NULL UNIQUE,
  refresh_expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  revoked_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sessions_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_sessions_user (user_id),
  INDEX idx_sessions_family (session_family_id)
) ENGINE=InnoDB;

-- Data awal master genres
INSERT INTO genres (name, description) VALUES
  ('Action RPG', 'Permainan peran dengan pertarungan real-time dan eksplorasi dunia.'),
  ('MOBA', 'Multiplayer Online Battle Arena kompetitif berbasis tim.'),
  ('Adventure', 'Permainan berfokus pada eksplorasi cerita dan pemecahan teka-teki.'),
  ('Strategy', 'Permainan taktik dan manajemen sumber daya.');