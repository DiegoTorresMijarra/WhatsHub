-- Esquema Postgres (Neon). Aplicar con: psql "$DATABASE_URL" -f db/schema.sql
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  display_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Admin: se decide por la variable de entorno ADMIN_EMAILS, no se guarda aquí.
-- name_confirmed: el usuario ha elegido su nombre visible (se le pide al entrar la primera vez).
ALTER TABLE users ADD COLUMN IF NOT EXISTS name_confirmed boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS login_tokens (
  token_hash text PRIMARY KEY,          -- hash del enlace
  code_hash text NOT NULL,              -- hash del código de 6 dígitos
  email text NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);

CREATE TABLE IF NOT EXISTS sessions (
  id_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS parties (
  id text PRIMARY KEY,
  short_name text NOT NULL,
  name text NOT NULL,
  candidate text,
  cis_pct numeric(4,1) NOT NULL DEFAULT 0,
  color text,
  sort int NOT NULL DEFAULT 0,
  is_other boolean NOT NULL DEFAULT false
);

-- Una porra por usuario (PK = user_id), global para todas sus ligas.
CREATE TABLE IF NOT EXISTS predictions (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS prediction_seats (
  user_id uuid REFERENCES predictions(user_id) ON DELETE CASCADE,
  party_id text REFERENCES parties(id),
  seats int NOT NULL CHECK (seats >= 0 AND seats <= 350),
  PRIMARY KEY (user_id, party_id)
);
CREATE TABLE IF NOT EXISTS prediction_plans (
  user_id uuid REFERENCES predictions(user_id) ON DELETE CASCADE,
  slot char(1) CHECK (slot IN ('A','B')),
  kind text NOT NULL CHECK (kind IN ('government','repeat')),
  candidate_party_id text REFERENCES parties(id),
  PRIMARY KEY (user_id, slot)
);
CREATE TABLE IF NOT EXISTS prediction_plan_supporters (
  user_id uuid, slot char(1),
  party_id text REFERENCES parties(id),
  PRIMARY KEY (user_id, slot, party_id),
  FOREIGN KEY (user_id, slot) REFERENCES prediction_plans(user_id, slot) ON DELETE CASCADE
);

-- «Votante orgulloso»: partido que el usuario elige mostrar (opcional; visible para los miembros de sus ligas).
ALTER TABLE users ADD COLUMN IF NOT EXISTS voted_party_id text REFERENCES parties(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS leagues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  invite_code text UNIQUE NOT NULL,
  owner_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- public_predictions: los miembros ven las porras de los demás desde el principio (no solo tras el cierre).
ALTER TABLE leagues ADD COLUMN IF NOT EXISTS public_predictions boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS league_members (
  league_id uuid REFERENCES leagues(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (league_id, user_id)
);

-- Resultados oficiales (subidos por CSV).
CREATE TABLE IF NOT EXISTS results_seats (
  party_id text PRIMARY KEY REFERENCES parties(id),
  seats int NOT NULL CHECK (seats >= 0)
);
CREATE TABLE IF NOT EXISTS results_pact (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  kind text NOT NULL CHECK (kind IN ('government','repeat')),
  candidate_party_id text REFERENCES parties(id),
  supporters text[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS settings (
  key text PRIMARY KEY,
  value text NOT NULL
);
INSERT INTO settings(key, value) VALUES ('closes_at', '2026-11-29T19:00:00Z')
  ON CONFLICT DO NOTHING;
