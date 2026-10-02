CREATE TABLE shares (
  token           text PRIMARY KEY,
  title           text    NOT NULL,
  content         jsonb   NOT NULL,
  manage_key_hash char(64) NOT NULL,
  created_at      bigint  NOT NULL,
  updated_at      bigint  NOT NULL
);
