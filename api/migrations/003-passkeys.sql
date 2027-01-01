-- Authenticators store this handle, so it must not reveal the email address.
ALTER TABLE users ADD COLUMN passkey_user uuid NOT NULL DEFAULT gen_random_uuid();

CREATE TABLE passkeys (
  id uuid PRIMARY KEY,
  credential text NOT NULL UNIQUE,
  email text NOT NULL REFERENCES users ON DELETE CASCADE,
  public_key bytea NOT NULL,
  counter bigint NOT NULL,
  transports text[] NOT NULL,
  created timestamptz NOT NULL DEFAULT now(),
  last_used timestamptz
);
CREATE INDEX passkeys_owner ON passkeys (email, created);

-- A NULL email marks a sign-in challenge. Registration belongs to an account.
CREATE TABLE passkey_challenges (
  token text PRIMARY KEY,
  challenge text NOT NULL,
  email text REFERENCES users ON DELETE CASCADE,
  expires timestamptz NOT NULL
);
CREATE INDEX passkey_challenges_expiry ON passkey_challenges (expires);
