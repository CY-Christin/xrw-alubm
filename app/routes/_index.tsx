import { useEffect, useRef, useState } from "react";
import {
  json,
  redirect,
  type ActionFunctionArgs,
  type HeadersFunction,
  type LoaderFunctionArgs,
} from "@remix-run/cloudflare";
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useNavigationType,
  type ShouldRevalidateFunction,
} from "@remix-run/react";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { encodeId } from "~/utils/hashids";
import { createSessionStorage } from "~/sessions.server";
import { verifyTurnstileToken } from "~/utils/turnstile.server";
import LazyImg from "~/components/LazyImg";
import AppreciateSection from "~/components/AppreciateSection";
import ThemeToggle from "~/components/ThemeToggle";

const SITE_KEY = "your-turnstile-site-key";

export const headers: HeadersFunction = ({ loaderHeaders }) => {
  const h = new Headers();
  const cc = loaderHeaders.get("Cache-Control");
  if (cc) h.set("Cache-Control", cc);
  // Forward the seed cookie set by the loader (reload / first-visit) onto the
  // document response.
  const sc = loaderHeaders.get("Set-Cookie");
  if (sc) h.append("Set-Cookie", sc);
  return h;
};

// Keep the album list stable when returning to the home page (e.g. the back
// button or a swipe-back from a detail page) instead of re-rolling a new random
// set. The list only changes on an explicit refresh: "换一批" sets a new `?r=`
// seed (search changes → revalidates), and a full browser reload re-runs the
// loader server-side. Arriving at "/" from another route reuses what was loaded.
export const shouldRevalidate: ShouldRevalidateFunction = ({
  currentUrl,
  nextUrl,
  defaultShouldRevalidate,
}) => {
  if (nextUrl.pathname === "/" && currentUrl.pathname !== "/") {
    return false;
  }
  return defaultShouldRevalidate;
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

  if (!token) {
    return json({ error: "请完成人机验证。", retryable: true }, { status: 400 });
  }

  const { success, codes } = await verifyTurnstileToken(token, env.TURNSTILE_SECRET_KEY, ip);

  if (success) {
    const { getSession, commitSession } = createSessionStorage(env);
    const session = await getSession(request.headers.get("Cookie"));
    session.set("isVerified", true);
    return redirect("/", { headers: { "Set-Cookie": await commitSession(session) } });
  }

  // Token reuse/expiry/transient errors are safe to silently retry with a fresh
  // token; everything else gets a plain "try again".
  const retryable =
    codes.includes("timeout-or-duplicate") || codes.includes("internal-error");
  return json(
    { error: retryable ? "验证已过期，正在重试…" : "验证失败，请重试。", retryable },
    { status: 400 }
  );
};

export const loader = async ({ request, context }: LoaderFunctionArgs) => {
  const env = context.cloudflare.env as Env;
  const { getSession, commitSession } = createSessionStorage(env);
  const session = await getSession(request.headers.get("Cookie"));

  if (!session.get("isVerified")) {
    // no-store so a back/bfcache restore never serves a stale gate (and a
    // long-dead Turnstile token) from the edge or the browser.
    return json(
      { isVerified: false, albums: [], recentAlbums: [] },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  // The shuffle seeds live in the session cookie, not the URL: the list stays
  // stable across back/forward/reload (the loader always reads the same seeds),
  // and the URL stays clean. "换一批" hits `/?shuffle=random|recent` to rotate a
  // seed, then we redirect back to a clean URL. Because the redirect target ("/")
  // already has seeds in the cookie, it never redirects again — no loop.
  const url = new URL(request.url);
  const rand = () => Math.random().toString(36).slice(2, 12);
  const shuffle = url.searchParams.get("shuffle");
  // A browser reload (Cmd+R → `max-age=0`, hard reload → `no-cache`) means "give
  // me a fresh set". Client navigations (return from a detail page, the 换一批
  // redirect) don't send this header, so they keep the current set.
  const cc = request.headers.get("Cache-Control") || "";
  const isReload = cc.includes("max-age=0") || cc.includes("no-cache");

  let homeSeed = session.get("rk");
  let recentSeed = session.get("rcr");
  let setCookie = false;

  if (isReload) {
    homeSeed = rand();
    recentSeed = rand();
    session.set("rk", homeSeed);
    session.set("rcr", recentSeed);
    setCookie = true;
  } else {
    if (!homeSeed || shuffle === "random") {
      homeSeed = rand();
      session.set("rk", homeSeed);
      setCookie = true;
    }
    if (!recentSeed || shuffle === "recent") {
      recentSeed = rand();
      session.set("rcr", recentSeed);
      setCookie = true;
    }
  }

  // 换一批 carries ?shuffle → strip it with a redirect to a clean URL. (A reload
  // never redirects — it renders the new set directly — so it can't loop.)
  if (shuffle) {
    return redirect(shuffle === "recent" ? "/#recent-updates" : "/#random-albums", {
      headers: { "Set-Cookie": await commitSession(session) },
    });
  }

  const randomSeed = seedToUnit(homeSeed);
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

  const respHeaders: Record<string, string> = { "Cache-Control": "no-store" };
  // Persist freshly created / reloaded seeds (the 换一批 path already committed
  // via its redirect and returned earlier).
  if (setCookie) respHeaders["Set-Cookie"] = await commitSession(session);

  return json(
    { isVerified: true, albums: normalizedAlbums, recentAlbums: normalizedRecentAlbums },
    { headers: respHeaders }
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

function AlbumCard({ album, idx, instant }: { album: Album; idx: number; instant?: boolean }) {
  return (
    <Link
      to={album.href}
      className={`album-card${instant ? "" : " stagger-in"}`}
      style={
        instant
          ? undefined
          : { animationDelay: `${Math.min(idx * 40, 600)}ms`, transform: "translateY(12px)" }
      }
    >
      <div className="album-cover">
        {album.cover ? (
          <LazyImg src={album.cover} alt={album.title} eager={idx < 8} instant={instant} />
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
      to="/?shuffle=random#random-albums"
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

function RecentRefreshButton() {
  const [spinning, setSpinning] = useState(false);
  return (
    <Link
      to="/?shuffle=recent#recent-updates"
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

// Whether the home page has already mounted in this SPA session. A POP back from
// a detail page then skips the entry animation (feels instant), while first
// load / 换一批 / reload still animate (new content).
let homeVisited = false;

export default function Index() {
  const loaderData = useLoaderData<typeof loader>();
  const isVerified = loaderData.isVerified;
  const albums = Array.isArray(loaderData.albums) ? loaderData.albums : [];
  const recentAlbums = Array.isArray(loaderData.recentAlbums) ? loaderData.recentAlbums : [];
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const instant = useNavigationType() === "POP" && homeVisited;
  useEffect(() => {
    homeVisited = true;
  }, []);
  const isSubmitting = navigation.state === "submitting";
  const formRef = useRef<HTMLFormElement>(null);
  const turnstileRef = useRef<TurnstileInstance | undefined>(undefined);
  const retriesRef = useRef(0);
  const [failed, setFailed] = useState(false);
  const [widgetError, setWidgetError] = useState(false);
  const MAX_RETRIES = 2;

  // Server rejected the token (expired/duplicate/transient) → fetch a fresh
  // token and let onSuccess auto-resubmit, capped so a hard failure (e.g. bad
  // secret) can't loop forever.
  useEffect(() => {
    if (!actionData?.error) return;
    if (retriesRef.current >= MAX_RETRIES) {
      setFailed(true);
      return;
    }
    retriesRef.current += 1;
    turnstileRef.current?.reset();
  }, [actionData]);

  const manualRetry = () => {
    retriesRef.current = 0;
    setFailed(false);
    setWidgetError(false);
    turnstileRef.current?.reset();
  };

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
              ref={turnstileRef}
              siteKey={SITE_KEY}
              options={{
                theme: "auto",
                size: "flexible",
                retry: "auto",
                refreshExpired: "auto",
                appearance: "always",
              }}
              onSuccess={() => {
                setWidgetError(false);
                // idle-only avoids a double submit if a refresh fires onSuccess again
                if (navigation.state === "idle" && formRef.current) {
                  formRef.current.requestSubmit();
                }
              }}
              onExpire={() => turnstileRef.current?.reset()}
              onTimeout={() => turnstileRef.current?.reset()}
              onError={() => setWidgetError(true)}
            />
          </Form>

          {isSubmitting && <p className="gate-hint">验证中…</p>}

          {failed ? (
            <div className="gate-error">
              <p>验证失败，请重试。</p>
              <button type="button" className="gate-retry" onClick={manualRetry}>
                重试
              </button>
            </div>
          ) : widgetError ? (
            <div className="gate-error">
              <p>验证组件加载失败，请检查网络后重试。</p>
              <button type="button" className="gate-retry" onClick={manualRetry}>
                重试
              </button>
            </div>
          ) : actionData?.error ? (
            <p className="gate-hint">{actionData.error}</p>
          ) : null}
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
            <RecentRefreshButton />
          </div>

          <div className="albums-grid recent-grid">
            {(recentAlbums as Album[]).map((album, idx) => (
              <AlbumCard key={album.id} album={album} idx={idx} instant={instant} />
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
              <AlbumCard key={album.id} album={album} idx={idx} instant={instant} />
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
