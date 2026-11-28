-- Liens temporaires pour choisir un nouveau mot de passe (changer depuis le profil, ou mot de
-- passe oublié). Seule l'EMPREINTE du jeton est gardée (sha-256) : une copie de la base ne permet
-- pas de reconstituer un lien. Un lien sert une fois (used_at) et expire (expires_at).
-- Additif et rejouable.
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash  text PRIMARY KEY,
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz
);
CREATE INDEX IF NOT EXISTS password_resets_account_idx ON password_resets (account_id, created_at);
