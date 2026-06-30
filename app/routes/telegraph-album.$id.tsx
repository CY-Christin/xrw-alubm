import { json, redirect, type LoaderFunctionArgs } from "@remix-run/cloudflare";
import { useLoaderData, useNavigate } from "@remix-run/react";
import { useCallback, useState } from "react";
import { decodeId } from "~/utils/hashids";
import { createSessionStorage } from "~/sessions.server";
import { usePhotoDimensions } from "~/hooks/usePhotoDimensions";
import JustifiedRows from "~/components/JustifiedRows";
import Lightbox from "~/components/Lightbox";
import ThemeToggle from "~/components/ThemeToggle";
import LikeButton from "~/components/LikeButton";
import { useLikes } from "~/hooks/useLikes";
import { getAlbumLikeCount } from "~/utils/likes.server";

interface Env {
  DB: D1Database;
  SESSION_SECRET?: string;
}

export const loader = async ({ params, request, context }: LoaderFunctionArgs) => {
  const env = context.cloudflare.env as Env;
  const { getSession } = createSessionStorage(env);
  const session = await getSession(request.headers.get("Cookie"));
  if (!session.get("isVerified")) return redirect("/");

  const { id: hash } = params;
  if (!hash) throw new Response("Not Found", { status: 404 });

  const realId = decodeId(hash);
  if (!realId) throw new Response("Invalid Album ID", { status: 404 });

  const album = await env.DB.prepare("SELECT * FROM telegraph_albums WHERE id = ?").bind(realId).first();
  if (!album) throw new Response("Not Found", { status: 404 });

  const { results: photos } = await env.DB.prepare(
    "SELECT * FROM telegraph_photos WHERE album_id = ? ORDER BY sort_order"
  )
    .bind(realId)
    .all();

  const likeCount = await getAlbumLikeCount(env.DB, "telegraph", realId);

  return json({ album, photos, albumId: realId, likeCount });
};

export default function TelegraphAlbumDetail() {
  const { album, photos, albumId, likeCount } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const { count, likePhoto, likeAlbum } = useLikes({
    albumType: "telegraph",
    albumId,
    initialCount: likeCount,
  });
  const { photosWithDimensions } = usePhotoDimensions(
    photos as { id: number; album_id: number; url: string }[]
  );

  const [lightIdx, setLightIdx] = useState<number | null>(null);

  const open = useCallback((i: number) => setLightIdx(i), []);
  const select = useCallback((i: number) => setLightIdx(i), []);
  const close = useCallback(() => setLightIdx(null), []);
  const prev = useCallback(() => {
    setLightIdx((i) => (i === null ? null : (i - 1 + photos.length) % photos.length));
  }, [photos.length]);
  const next = useCallback(() => {
    setLightIdx((i) => (i === null ? null : (i + 1) % photos.length));
  }, [photos.length]);

  return (
    <div className="detail page-enter">
      <div className="detail-top">
        <button className="back-link" onClick={() => navigate(-1)}>
          <span className="arrow">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4">
              <path d="M9 2L3 7L9 12" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          返回
        </button>
        <div className="detail-top-right">
          <span className="detail-counter">
            {String(photos.length).padStart(2, "0")} 张
          </span>
          <ThemeToggle />
        </div>
      </div>

      <h1 className="detail-title">{album.title as string}</h1>
      <div className="detail-like-row">
        <LikeButton count={count} onLike={likeAlbum} />
        <span className="detail-like-hint">双击大图也能点赞</span>
      </div>

      <JustifiedRows photos={photosWithDimensions} onOpen={open} />

      <Lightbox
        photos={photosWithDimensions}
        idx={lightIdx}
        onClose={close}
        onPrev={prev}
        onNext={next}
        onSelect={select}
        onLikePhoto={likePhoto}
      />
    </div>
  );
}
