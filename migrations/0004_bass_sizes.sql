-- How much of each saved sound file is the bass track, read from the file once.
create table bass_sizes (
  key text primary key,          -- the file's name in storage
  etag text not null,            -- the file it was read from; another etag means it was saved again
  bytes integer not null
);
