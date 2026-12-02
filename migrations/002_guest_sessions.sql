BEGIN;

CREATE TABLE IF NOT EXISTS friendverse.guests (
  owner_hash text PRIMARY KEY CHECK (owner_hash ~ '^[a-f0-9]{64}$'),
  display_name text CHECK (display_name IS NULL OR char_length(btrim(display_name)) BETWEEN 1 AND 24),
  first_recorded_at timestamptz NOT NULL DEFAULT now()
);

-- Older ownership credentials remain valid. A test title is not a verified guest name.
INSERT INTO friendverse.guests (owner_hash, first_recorded_at)
SELECT owner_hash, min(created_at)
FROM friendverse.quizzes
WHERE owner_hash ~ '^[a-f0-9]{64}$'
GROUP BY owner_hash
ON CONFLICT (owner_hash) DO NOTHING;

REVOKE ALL ON friendverse.guests FROM PUBLIC;
ALTER TABLE friendverse.guests ENABLE ROW LEVEL SECURITY;
COMMIT;
