import { createCookieSessionStorage } from "@remix-run/cloudflare";

type SessionData = {
  isVerified: boolean;
  rk?: string; // shuffle seed for the random ("随机漫游") section
  rcr?: string; // shuffle seed for the recent ("最近更新") section
};

type SessionFlashData = {
  error: string;
};

export interface SessionEnv {
  SESSION_SECRET?: string;
}

// The cookie secret comes from the Cloudflare env (a Pages secret), which is
// only available per-request — so build the storage from `context.cloudflare.env`
// at the call site rather than at module load. The fallback is for local runs
// without a configured secret and must never be relied on in production.
export function createSessionStorage(env: SessionEnv) {
  return createCookieSessionStorage<SessionData, SessionFlashData>({
    cookie: {
      name: "__session",
      httpOnly: true,
      maxAge: 60 * 60 * 24,
      path: "/",
      sameSite: "lax",
      secrets: [env.SESSION_SECRET || "dev-insecure-secret-set-SESSION_SECRET"],
      secure: true,
    },
  });
}
