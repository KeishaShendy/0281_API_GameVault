-- 1. Tabel Pengguna (Admin & Gamer)
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'GAMER' CHECK (role IN ('ADMIN', 'GAMER')),
    refresh_token TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Tabel Master Genre Game
CREATE TABLE IF NOT EXISTS genres (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    description TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. Tabel Katalog Judul Game (Relasi ke genres)
CREATE TABLE IF NOT EXISTS games (
    id SERIAL PRIMARY KEY,
    genre_id INT NOT NULL,
    title VARCHAR(120) NOT NULL,
    platform VARCHAR(60) NOT NULL,
    release_year INT NOT NULL,
    developer VARCHAR(100) NOT NULL,
    synopsis TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_games_genre FOREIGN KEY (genre_id)
        REFERENCES genres(id) ON DELETE RESTRICT ON UPDATE CASCADE
);

-- 4. Tabel Jurnal & Review Bermain (Relasi ke users & games)
CREATE TABLE IF NOT EXISTS journals (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL,
    game_id INT NOT NULL,
    entry_title VARCHAR(120) NOT NULL,
    review_content TEXT NOT NULL,
    rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    play_status VARCHAR(20) NOT NULL DEFAULT 'PLAYING' CHECK (play_status IN ('PLAYING', 'COMPLETED', 'ON_HOLD', 'DROPPED')),
    play_hours NUMERIC(6,1) NOT NULL DEFAULT 0.0,
    played_date DATE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_journals_user FOREIGN KEY (user_id)
        REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_journals_game FOREIGN KEY (game_id)
        REFERENCES games(id) ON DELETE RESTRICT ON UPDATE CASCADE
);

-- Data awal contoh Genre
INSERT INTO genres (name, description) VALUES
('Action', 'Permainan yang berfokus pada ketangkasan dan pertarungan waktu nyata.'),
('RPG', 'Role-Playing Game dengan pengembangan karakter dan alur cerita.'),
('MOBA', 'Multiplayer Online Battle Arena berbasis strategi tim.'),
('Adventure', 'Permainan eksplorasi dunia dan pemecahan teka-teki.'),
('Simulation', 'Permainan simulasi aktivitas atau manajemen dunia virtual.')
ON CONFLICT (name) DO NOTHING;