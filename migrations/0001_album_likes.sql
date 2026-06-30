-- Douyin-style likes: raw counters, no per-user de-dup (bots are stopped at the
-- Turnstile gate, and repeat double-taps from a real visitor are meant to count).
-- A photo double-tap bumps both its photo row and the album row; the album
-- button bumps only the album row. Counts are upserted with count = count + N.

CREATE TABLE IF NOT EXISTS album_likes (
  album_type TEXT NOT NULL,     -- 'original' | 'telegraph'
  album_id   INTEGER NOT NULL,
  count      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (album_type, album_id)
);

CREATE TABLE IF NOT EXISTS photo_likes (
  album_type TEXT NOT NULL,     -- 'original' | 'telegraph'
  photo_id   INTEGER NOT NULL,
  count      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (album_type, photo_id)
);
