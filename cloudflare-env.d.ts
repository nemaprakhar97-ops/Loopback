declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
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
