declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    /** Workers AI, for voice notes. Missing in local development without a Cloudflare login. */
    AI?: { run(model: string, input: unknown): Promise<unknown> };
    /** Optional Brave Search API key: finds LinkedIn profiles for people named in a voice note. */
    BRAVE_SEARCH_KEY?: string;
    MODERATOR_EMAILS?: string;
    GOOGLE_CLIENT_ID?: string;
    GOOGLE_CLIENT_SECRET?: string;
    /** "1" enables a passwordless sign-in on localhost only. Never set in production. */
    DEV_LOGIN?: string;
    DEV_LOGIN_EMAIL?: string;
    /** Domain that receives forwarded recruitment emails, e.g. in.example.com. Unset until bought. */
    INBOUND_DOMAIN?: string;
  }
}
