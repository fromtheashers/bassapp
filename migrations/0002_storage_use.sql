-- How many storage operations the app has asked for each month, so it can stop
-- before Cloudflare's free allowance runs out. Class A writes and lists; class B reads.
create table storage_use (
  month text primary key,        -- 2026-12
  class_a integer not null,
  class_b integer not null
);
