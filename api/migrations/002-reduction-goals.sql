-- NULL preserves the existing build-habit behavior. Zero is a valid goal.
ALTER TABLE habits ADD COLUMN weekly_limit smallint
  CHECK (weekly_limit BETWEEN 0 AND 693);
