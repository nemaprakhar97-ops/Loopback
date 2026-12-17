/** Loopback's public address. Every other host that reaches this Worker is sent here. */
export const CANONICAL_HOST = "loopbackjobs.com";

/**
 * Sends visitors on the old workers.dev address, or on www, to the same page on
 * loopbackjobs.com. Local development (localhost) is left alone.
 */
export function canonicalRedirect(request: Request): Response | null {
  const url = new URL(request.url);
  const host = url.hostname.toLowerCase();
  if (!host.endsWith(".workers.dev") && host !== "www." + CANONICAL_HOST) return null;
  url.protocol = "https:";
  url.hostname = CANONICAL_HOST;
  url.port = "";
  // 308 keeps the method and body of a POST; 301 is the usual permanent move for pages.
  const status = request.method === "GET" || request.method === "HEAD" ? 301 : 308;
  return new Response(null, { status, headers: { Location: url.toString() } });
}
