// Loopback's own sign-in: Google OpenID Connect (authorization code + PKCE) and
// opaque session cookies stored as SHA-256 hashes in D1. Nothing about identity is
// read from request headers, so the app is safe to run on any host.
import { env } from "cloudflare:workers";

export interface Identity {
  userId: string;
  email: string;
  name: string;
}

const SESSION_DAYS = 30;
const STATE_MINUTES = 10;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function db(): D1Database {
  if (!env.DB) throw new Error("Database binding DB is missing.");
  return env.DB;
}

function base64url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomToken(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function secure(request: Request): boolean {
  return new URL(request.url).protocol === "https:";
}

// __Host- cookies must be Secure, so local http development uses a plain name.
export function sessionCookieName(request: Request): string {
  return secure(request) ? "__Host-loopback_session" : "loopback_session";
}
function stateCookieName(request: Request): string {
  return secure(request) ? "__Host-loopback_oauth" : "loopback_oauth";
}

function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("Cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return undefined;
}

function cookie(request: Request, name: string, value: string, maxAge: number): string {
  return [
    `${name}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
    ...(secure(request) ? ["Secure"] : []),
  ].join("; ");
}

/** Only same-site relative paths are allowed, so sign-in can't redirect elsewhere. */
export function safeReturnTo(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\"))
    return "/";
  if (/[\u0000-\u001f]/.test(value) || value.length > 300) return "/";
  return value;
}

function redirect(location: string, cookies: string[] = []): Response {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(null, { status: 302, headers });
}

/** Resolves the signed-in user from the session cookie, or null. */
export async function identify(request: Request): Promise<Identity | null> {
  const token = readCookie(request, sessionCookieName(request));
  if (!token || token.length > 100 || !env.DB) return null;
  const row = await db()
    .prepare(
      "SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
    )
    .bind(await sha256(token), new Date().toISOString())
    .first<{ id: string; email: string; name: string }>();
  return row ? { userId: row.id, email: row.email, name: row.name } : null;
}

async function startSession(request: Request, user: Identity, returnTo: string) {
  const now = new Date();
  const token = randomToken();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400000).toISOString();
  const database = db();
  await database.batch([
    database
      .prepare(
        "INSERT INTO users (id, email, name, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET email = excluded.email, name = excluded.name, last_seen_at = excluded.last_seen_at",
      )
      .bind(user.userId, user.email, user.name, now.toISOString(), now.toISOString()),
    database
      .prepare(
        "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
      )
      .bind(await sha256(token), user.userId, now.toISOString(), expires),
    database.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now.toISOString()),
  ]);
  return redirect(returnTo, [
    cookie(request, sessionCookieName(request), token, SESSION_DAYS * 86400),
    cookie(request, stateCookieName(request), "", 0),
  ]);
}

function devLoginAllowed(request: Request): boolean {
  return env.DEV_LOGIN === "1" && LOCAL_HOSTS.has(new URL(request.url).host.replace(/:\d+$/, ""));
}

export async function signIn(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const returnTo = safeReturnTo(url.searchParams.get("return_to"));
  if (devLoginAllowed(request)) {
    const email = env.DEV_LOGIN_EMAIL || "dev@loopback.local";
    return startSession(
      request,
      { userId: "dev:" + email, email, name: "Local developer" },
      returnTo,
    );
  }
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET)
    return new Response("Sign-in is not configured yet.", { status: 503 });
  const state = randomToken();
  const verifier = randomToken();
  const challenge = base64url(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))),
  );
  const now = new Date();
  const database = db();
  await database.batch([
    database.prepare("DELETE FROM auth_states WHERE expires_at <= ?").bind(now.toISOString()),
    database
      .prepare(
        "INSERT INTO auth_states (state_hash, verifier, return_to, expires_at) VALUES (?, ?, ?, ?)",
      )
      .bind(
        await sha256(state),
        verifier,
        returnTo,
        new Date(now.getTime() + STATE_MINUTES * 60000).toISOString(),
      ),
  ]);
  const google = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  google.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: url.origin + "/auth/callback",
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return redirect(google.toString(), [
    cookie(request, stateCookieName(request), state, STATE_MINUTES * 60),
  ]);
}

function decodeJwtPayload(token: string): Record<string, unknown> {
  const part = token.split(".")[1];
  if (!part) throw new Error("Malformed ID token.");
  const padded = part
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(part.length / 4) * 4, "=");
  const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
}

function failed(message: string): Response {
  return new Response(message + " Please go back and try signing in again.", {
    status: 400,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export async function callback(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  if (!state || !code) return failed("Sign-in was cancelled.");
  // The state must match the cookie set on this browser, which blocks login CSRF.
  if (readCookie(request, stateCookieName(request)) !== state) return failed("Sign-in expired.");
  const database = db();
  const stateHash = await sha256(state);
  const saved = await database
    .prepare("SELECT verifier, return_to, expires_at FROM auth_states WHERE state_hash = ?")
    .bind(stateHash)
    .first<{ verifier: string; return_to: string; expires_at: string }>();
  await database.prepare("DELETE FROM auth_states WHERE state_hash = ?").bind(stateHash).run();
  if (!saved || saved.expires_at <= new Date().toISOString()) return failed("Sign-in expired.");
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET)
    return new Response("Sign-in is not configured yet.", { status: 503 });

  // The ID token comes straight from Google's token endpoint over TLS, so its
  // signature need not be re-verified (OpenID Connect Core 3.1.3.7); claims still are.
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: url.origin + "/auth/callback",
      grant_type: "authorization_code",
      code_verifier: saved.verifier,
    }),
  });
  if (!response.ok) return failed("Google did not accept the sign-in.");
  const tokens = (await response.json()) as { id_token?: string };
  if (!tokens.id_token) return failed("Google did not return an identity.");
  const claims = decodeJwtPayload(tokens.id_token);
  const now = Date.now() / 1000;
  if (
    !["accounts.google.com", "https://accounts.google.com"].includes(String(claims.iss)) ||
    claims.aud !== env.GOOGLE_CLIENT_ID ||
    typeof claims.exp !== "number" ||
    claims.exp < now ||
    typeof claims.sub !== "string" ||
    typeof claims.email !== "string" ||
    claims.email_verified !== true
  )
    return failed("Your Google account could not be verified.");
  const name = typeof claims.name === "string" ? claims.name.slice(0, 120) : "";
  return startSession(
    request,
    { userId: "google:" + claims.sub, email: claims.email.toLowerCase(), name },
    safeReturnTo(saved.return_to),
  );
}

export async function signOut(request: Request): Promise<Response> {
  const returnTo = safeReturnTo(new URL(request.url).searchParams.get("return_to"));
  if (request.headers.get("Sec-Fetch-Site") === "cross-site") return redirect(returnTo);
  const token = readCookie(request, sessionCookieName(request));
  if (token && env.DB)
    await db()
      .prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await sha256(token))
      .run();
  return redirect(returnTo, [cookie(request, sessionCookieName(request), "", 0)]);
}
