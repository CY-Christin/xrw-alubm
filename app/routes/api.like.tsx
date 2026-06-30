import { json, type ActionFunctionArgs } from "@remix-run/cloudflare";
import { createSessionStorage } from "~/sessions.server";
import {
  applyLikes,
  clampDelta,
  getAlbumLikeCount,
  MAX_TARGETS_PER_REQUEST,
  normalizeAlbumType,
} from "~/utils/likes.server";

interface Env {
  DB: D1Database;
  SESSION_SECRET?: string;
}

// Payload (JSON): { albumType, albumId, likes?: [{photoId, delta}], albumDelta? }
// `likes` are photo double-taps (each also bumps the album); `albumDelta` is the
// album-level button. Empty/zero deltas are dropped.
export const action = async ({ request, context }: ActionFunctionArgs) => {
  const env = context.cloudflare.env as Env;
  const { getSession } = createSessionStorage(env);
  const session = await getSession(request.headers.get("Cookie"));
  if (!session.get("isVerified")) {
    return json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const payload = await readPayload(request);
  const albumType = normalizeAlbumType(payload.albumType);
  const albumId = Number(payload.albumId);

  if (!albumType || !Number.isInteger(albumId) || albumId <= 0) {
    return json({ ok: false, error: "Invalid album payload" }, { status: 400 });
  }

  const rawLikes = Array.isArray(payload.likes) ? payload.likes : [];
  const photoDeltas = rawLikes
    .slice(0, MAX_TARGETS_PER_REQUEST)
    .map((item) => {
      const r = item as Record<string, unknown>;
      return { photoId: Number(r.photoId), delta: clampDelta(r.delta) };
    })
    .filter((p) => Number.isInteger(p.photoId) && p.photoId > 0 && p.delta > 0);

  const albumOnlyDelta = clampDelta(payload.albumDelta);

  const totalDelta = albumOnlyDelta + photoDeltas.reduce((s, p) => s + p.delta, 0);
  if (totalDelta <= 0) {
    const count = await getAlbumLikeCount(env.DB, albumType, albumId);
    return json({ ok: true, count });
  }

  const count = await applyLikes(env.DB, albumType, albumId, photoDeltas, albumOnlyDelta);

  return json({ ok: true, count });
};

export const loader = async () => {
  return json({ ok: false, error: "Method Not Allowed" }, { status: 405 });
};

async function readPayload(request: Request): Promise<Record<string, unknown>> {
  const contentType = request.headers.get("Content-Type") || "";
  if (contentType.includes("application/json")) {
    return (await request.json()) as Record<string, unknown>;
  }
  const formData = await request.formData();
  return Object.fromEntries(formData.entries());
}
