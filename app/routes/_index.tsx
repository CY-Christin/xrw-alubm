import { useRef, useState } from "react";
import {
  json,
  redirect,
  type ActionFunctionArgs,
  type HeadersFunction,
  type LoaderFunctionArgs,
} from "@remix-run/cloudflare";
import { Form, Link, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import { Turnstile } from "@marsidev/react-turnstile";
import { encodeId } from "~/utils/hashids";
import { createSessionStorage } from "~/sessions.server";
import { verifyTurnstileToken } from "~/utils/turnstile.server";
import LazyImg from "~/components/LazyImg";
import AppreciateSection from "~/components/AppreciateSection";
import ThemeToggle from "~/components/ThemeToggle";

const SITE_KEY = "your-turnstile-site-key";

export const headers: HeadersFunction = ({ loaderHeaders }) => {
  const cc = loaderHeaders.get("Cache-Control");
  return cc ? { "Cache-Control": cc } : {};
};

interface Env {
  DB: D1Database;
  SESSION_SECRET?: string;
  TURNSTILE_SECRET_KEY: string;
}

type AlbumRow = {
  id: number;
  title: string;
  cover_url: string | null;
  photo_count: number | null;
};

const HOME_ALBUM_LIMIT = 24;
const RECENT_ALBUM_LIMIT = 8;

export const action = async ({ request, context }: ActionFunctionArgs) => {
  const env = context.cloudflare.env as Env;
  const formData = await request.formData();
  const token = formData.get("cf-turnstile-response") as string;
  const ip = request.headers.get("CF-Connecting-IP") || undefined;

  if (!token) return json({ error: "请完成人机验证。" }, { status: 400 });

  const isValid = await verifyTurnstileToken(token, env.TURNSTILE_SECRET_KEY, ip);

  if (isValid) {
    const { getSession, commitSession } = createSessionStorage(env);
    const session = await getSession(request.headers.get("Cookie"));
    session.set("isVerified", true);
    return redirect("/", { headers: { "Set-Cookie": await commitSession(session) } });
  }

  return json({ error: "验证失败，请重试。" }, { status: 400 });
};

export const loader = async ({ request, context }: LoaderFunctionArgs) => {
  const env = context.cloudflare.env as Env;
  const { getSession } = createSessionStorage(env);
  const session = await getSession(request.headers.get("Cookie"));

  if (!session.get("isVerified")) {
    return json({ isVerified: false, albums: [], recentAlbums: [], homeSeed: "" });
  }

  const url = new URL(request.url);
  const homeSeed = url.searchParams.get("r") || Math.random().toString(36).slice(2, 12);
  const randomSeed = seedToUnit(homeSeed);
  const recentSeed = url.searchParams.get("recent") || Math.random().toString(36).slice(2, 12);
  const baseAlbumQuery = `
    SELECT id, title, cover_url, photo_count
    FROM albums
  `;
  const { results: firstBatch } = await env.DB.prepare(
    `${baseAlbumQuery}
    WHERE random_key >= ?
    ORDER BY random_key
    LIMIT ?`
  )
    .bind(randomSeed, HOME_ALBUM_LIMIT)
    .all<AlbumRow>();

  let albums = firstBatch;

  if (albums.length < HOME_ALBUM_LIMIT) {
    const { results: secondBatch } = await env.DB.prepare(
      `${baseAlbumQuery}
      WHERE random_key < ?
      ORDER BY random_key
      LIMIT ?`
    )
      .bind(randomSeed, HOME_ALBUM_LIMIT - albums.length)
      .all<AlbumRow>();

    albums = [...albums, ...secondBatch];
  }

  const normalizedAlbums = albums.map((album) => ({
    id: encodeId(album.id),
    title: album.title,
    cover: album.cover_url,
    count: album.photo_count ?? 0,
    href: `/album/${encodeId(album.id)}`,
  }));

  const recentAlbums = await loadRandomTelegraphAlbums(env.DB, seedToUnit(recentSeed), RECENT_ALBUM_LIMIT);

  const normalizedRecentAlbums = recentAlbums.map((album) => ({
    id: encodeId(album.id),
    title: album.title,
    cover: album.cover_url,
    count: album.photo_count ?? 0,
    href: `/telegraph-album/${encodeId(album.id)}`,
  }));

  return json(
    { isVerified: true, albums: normalizedAlbums, recentAlbums: normalizedRecentAlbums, homeSeed },
    { headers: { "Cache-Control": "private, max-age=180" } }
  );
};

async function loadRandomTelegraphAlbums(db: D1Database, seed: number, limit: number) {
  const baseQuery = `
    SELECT id, title, cover_url, photo_count
    FROM telegraph_albums
  `;
  const { results: firstBatch } = await db.prepare(
    `${baseQuery}
    WHERE random_key >= ?
    ORDER BY random_key
    LIMIT ?`
  )
    .bind(seed, limit)
    .all<AlbumRow>();

  if (firstBatch.length >= limit) return firstBatch;

  const { results: secondBatch } = await db.prepare(
    `${baseQuery}
    WHERE random_key < ?
    ORDER BY random_key
    LIMIT ?`
  )
    .bind(seed, limit - firstBatch.length)
    .all<AlbumRow>();

  return [...firstBatch, ...secondBatch];
}

function seedToUnit(seed: string) {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967296;
}

type Album = {
  id: string;
  title: string;
  cover: string | null;
  count: number;
  href: string;
};

function BrandHeader() {
  return (
    <header className="home-header">
      <div className="brand">
        <span className="brand-mark" />
        <span className="brand-title">栖光集</span>
        <span className="brand-sub">A Light Archive</span>
      </div>
      <ThemeToggle />
    </header>
  );
}

function AlbumCard({ album, idx }: { album: Album; idx: number }) {
  return (
    <Link
      to={album.href}
      className="album-card stagger-in"
      style={{
        animationDelay: `${Math.min(idx * 40, 600)}ms`,
        transform: "translateY(12px)",
      }}
    >
      <div className="album-cover">
        {album.cover ? (
          <LazyImg src={album.cover} alt={album.title} eager={idx < 8} />
        ) : null}
        <div className="album-overlay">
          <div className="album-overlay-title">{album.title}</div>
          <div className="album-overlay-count">{album.count} 张</div>
        </div>
        <span className="hover-arrow" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M3 11L11 3M11 3H5M11 3V9" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </div>
    </Link>
  );
}

function RefreshButton() {
  const [spinning, setSpinning] = useState(false);
  return (
    <Link
      to={`/?r=${Math.random().toString(36).slice(2, 8)}`}
      className={`refresh-btn ${spinning ? "spinning" : ""}`}
      onClick={() => {
        setSpinning(true);
        setTimeout(() => setSpinning(false), 800);
      }}
    >
      <svg className="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
        <path d="M14 8a6 6 0 1 1-1.76-4.24" strokeLinecap="round" />
        <path d="M14 2v3.5h-3.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>换一批</span>
    </Link>
  );
}

function RecentRefreshButton({ homeSeed }: { homeSeed: string }) {
  const [spinning, setSpinning] = useState(false);
  const params = new URLSearchParams({
    r: homeSeed,
    recent: Math.random().toString(36).slice(2, 10),
  });

  return (
    <Link
      to={`/?${params.toString()}#recent-updates`}
      className={`refresh-btn ${spinning ? "spinning" : ""}`}
      onClick={() => {
        setSpinning(true);
        setTimeout(() => setSpinning(false), 800);
      }}
    >
      <svg className="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
        <path d="M14 8a6 6 0 1 1-1.76-4.24" strokeLinecap="round" />
        <path d="M14 2v3.5h-3.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>换一批</span>
    </Link>
  );
}

export default function Index() {
  const loaderData = useLoaderData<typeof loader>();
  const isVerified = loaderData.isVerified;
  const albums = Array.isArray(loaderData.albums) ? loaderData.albums : [];
  const recentAlbums = Array.isArray(loaderData.recentAlbums) ? loaderData.recentAlbums : [];
  const homeSeed = loaderData.homeSeed || "";
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";
  const formRef = useRef<HTMLFormElement>(null);

  if (!isVerified) {
    return (
      <div className="gate-page">
        <ThemeToggle floating />
        <div className="gate-brand">
          <span className="gate-brand-mark" />
          <span className="gate-brand-title">栖光集</span>
          <span className="gate-brand-sub">A Light Archive</span>
        </div>

        <div className="gate-card">
          <p className="gate-hint">请完成验证以访问图库</p>
          <Form method="post" ref={formRef}>
            <Turnstile
              siteKey={SITE_KEY}
              options={{ theme: "auto", size: "flexible" }}
              onSuccess={() => {
                if (formRef.current) formRef.current.requestSubmit();
              }}
            />
          </Form>
          {actionData?.error && <p className="gate-error">{actionData.error}</p>}
          {isSubmitting && <p className="gate-hint">验证中…</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="page-enter">
      <BrandHeader />
      <div className="home-body">
        <section className="home-section home-section-first" id="recent-updates">
          <div className="section-head">
            <div>
              <h2 className="section-title">最近更新</h2>
              <p className="section-sub">Telegraph Archive</p>
            </div>
            <RecentRefreshButton homeSeed={homeSeed} />
          </div>

          <div className="albums-grid recent-grid">
            {(recentAlbums as Album[]).map((album, idx) => (
              <AlbumCard key={album.id} album={album} idx={idx} />
            ))}
          </div>
        </section>

        <section className="home-section" id="random-albums">
          <div className="section-head">
            <div>
              <h2 className="section-title">随机漫游</h2>
              <p className="section-sub">Original Archive</p>
            </div>
            <RefreshButton />
          </div>

          <div className="albums-grid">
            {(albums as Album[]).map((album, idx) => (
              <AlbumCard key={album.id} album={album} idx={idx} />
            ))}
          </div>
        </section>

        <section className="home-footer">
          <AppreciateSection />
        </section>
      </div>
    </div>
  );
}
