BEGIN;
CREATE SCHEMA IF NOT EXISTS friendverse;
REVOKE ALL ON SCHEMA friendverse FROM PUBLIC;

CREATE TABLE friendverse.quizzes (
  id uuid PRIMARY KEY,
  owner_hash text NOT NULL,
  request_id uuid NOT NULL,
  share_token text NOT NULL UNIQUE,
  owner_name text NOT NULL CHECK (char_length(owner_name) BETWEEN 1 AND 24),
  questions jsonb NOT NULL CHECK (jsonb_array_length(questions) IN (5, 10, 15, 20)),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_hash, request_id)
);

CREATE TABLE friendverse.results (
  quiz_id uuid NOT NULL REFERENCES friendverse.quizzes(id) ON DELETE CASCADE,
  submission_id uuid NOT NULL,
  player_name text NOT NULL CHECK (char_length(player_name) BETWEEN 1 AND 24),
  correct integer NOT NULL,
  total integer NOT NULL CHECK (total IN (5, 10, 15, 20)),
  percentage integer GENERATED ALWAYS AS (round(correct * 100.0 / total)::integer) STORED,
  completed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (quiz_id, submission_id),
  CHECK (correct BETWEEN 0 AND total)
);
CREATE INDEX quiz_results_order ON friendverse.results (quiz_id, completed_at DESC, submission_id DESC);

CREATE TABLE friendverse.rate_limits (
  bucket text NOT NULL,
  window_start timestamptz NOT NULL,
  hits integer NOT NULL,
  PRIMARY KEY (bucket, window_start)
);
CREATE INDEX rate_window ON friendverse.rate_limits (window_start);
REVOKE ALL ON ALL TABLES IN SCHEMA friendverse FROM PUBLIC;
ALTER TABLE friendverse.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE friendverse.results ENABLE ROW LEVEL SECURITY;
ALTER TABLE friendverse.rate_limits ENABLE ROW LEVEL SECURITY;
COMMIT;
