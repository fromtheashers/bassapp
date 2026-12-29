-- Storage operations per day instead of per calendar month, so the app can add up
-- the last 31 days. A bill covers at most 31 days, whichever day it starts on.
create table storage_days (
  day text primary key,          -- 2026-12-29, UTC
  class_a integer not null,
  class_b integer not null
);
drop table storage_use;
