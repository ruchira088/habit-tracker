CREATE TABLE users (
  email text PRIMARY KEY,
  password text NOT NULL
);

CREATE TABLE sessions (
  token text PRIMARY KEY,
  email text NOT NULL REFERENCES users ON DELETE CASCADE,
  expires timestamptz NOT NULL
);
CREATE INDEX sessions_expiry ON sessions (expires);

CREATE TABLE habits (
  id uuid PRIMARY KEY,
  email text NOT NULL REFERENCES users ON DELETE CASCADE,
  name text NOT NULL,
  color smallint NOT NULL CHECK (color BETWEEN 0 AND 5),
  icon smallint NOT NULL CHECK (icon BETWEEN 0 AND 11),
  position bigint GENERATED ALWAYS AS IDENTITY
);
CREATE INDEX habits_owner ON habits (email, position);

CREATE TABLE activity (
  habit uuid REFERENCES habits ON DELETE CASCADE,
  day date,
  count smallint NOT NULL CHECK (count BETWEEN 1 AND 99),
  PRIMARY KEY (habit, day)
);
