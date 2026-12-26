-- Songs: charts, notes and corrections. No audio is ever stored.
create table songs (
  id text primary key,
  title text not null,
  artist text not null,
  source text not null,          -- JSON, SongSource
  artwork_url text not null,
  spotify_url text not null,
  original_key text not null,
  bpm integer not null,
  beats_per_bar integer not null,
  chart text not null,
  timings text not null,         -- JSON
  patterns text not null,        -- JSON
  bass_notes text not null,      -- JSON
  strings integer not null check (strings in (4, 5)),
  notes text not null,
  duration real not null,
  created_at text not null,      -- ISO 8601
  updated_at text not null
);

-- Where the helper on the home computer can be reached right now. One row.
create table helper_status (
  id integer primary key check (id = 1),
  url text not null,
  version integer not null,
  seen_at integer not null       -- milliseconds since 1970
);

-- Wrong passcodes from the last 15 minutes, to slow down guessing.
create table login_attempts (
  address text not null,
  at integer not null            -- milliseconds since 1970
);
create index login_attempts_address on login_attempts (address, at);
