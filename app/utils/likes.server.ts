// Douyin-style likes: plain counters, no per-user de-dup. Repeat likes count.
// Bot protection is the Turnstile gate upstream (api.like requires isVerified).
// Source of truth is D1 (album_likes / photo_likes, see migrations/0001_album_likes.sql).

export type AlbumType = "original" | "telegraph";

// Per-request guards so a forged payload can't inflate counts arbitrarily.
export const MAX_DELTA_PER_TARGET = 50;
export const MAX_TARGETS_PER_REQUEST = 100;

export function normalizeAlbumType(value: unknown): AlbumType | null {
  return value === "original" || value === "telegraph" ? value : null;
}

export function clampDelta(value: unknown): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(n, MAX_DELTA_PER_TARGET);
}

export async function getAlbumLikeCount(
  db: D1Database,
  albumType: AlbumType,
  albumId: number
): Promise<number> {
  const row = await db
    .prepare("SELECT count FROM album_likes WHERE album_type = ? AND album_id = ?")
    .bind(albumType, albumId)
    .first<{ count: number }>();
  return row?.count ?? 0;
}

type PhotoDelta = { photoId: number; delta: number };

// Applies a batch of likes atomically: bumps each photo row and the album row
// (album delta = sum of all photo/button deltas). Returns the album's new total.
export async function applyLikes(
  db: D1Database,
  albumType: AlbumType,
  albumId: number,
  photoDeltas: PhotoDelta[],
  albumOnlyDelta: number
): Promise<number> {
  const albumDelta =
    albumOnlyDelta + photoDeltas.reduce((sum, p) => sum + p.delta, 0);
  if (albumDelta <= 0) return getAlbumLikeCount(db, albumType, albumId);

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO album_likes (album_type, album_id, count) VALUES (?, ?, ?)
         ON CONFLICT(album_type, album_id) DO UPDATE SET count = count + excluded.count`
      )
      .bind(albumType, albumId, albumDelta),
  ];

  for (const p of photoDeltas) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO photo_likes (album_type, photo_id, count) VALUES (?, ?, ?)
           ON CONFLICT(album_type, photo_id) DO UPDATE SET count = count + excluded.count`
        )
        .bind(albumType, p.photoId, p.delta)
    );
  }

  await db.batch(stmts);
  return getAlbumLikeCount(db, albumType, albumId);
}
