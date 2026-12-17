import app from "vinext/server/fetch-handler";
import PostalMime from "postal-mime";
import { ingest } from "../lib/imports";
import { canonicalRedirect } from "../lib/canonical";

/** Largest forwarded email Loopback will read. Recruitment emails are far smaller. */
const MAX_EMAIL_BYTES = 2 * 1024 * 1024;

/** Strips tags from an HTML-only email so the classifier can read its text. */
function htmlText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"');
}

export default {
  ...app,
  fetch(request, env, ctx) {
    return canonicalRedirect(request) ?? app.fetch!(request, env, ctx);
  },
  /**
   * Cloudflare Email Routing sends every email for the inbound domain here.
   * The local part of the address is the user's private token. The email is read
   * in memory, reduced to a few facts, and never stored or forwarded anywhere.
   */
  async email(message: ForwardableEmailMessage): Promise<void> {
    const token = message.to.split("@")[0]?.toLowerCase() || "";
    if (message.rawSize > MAX_EMAIL_BYTES) {
      message.setReject("Message too large for Loopback.");
      return;
    }
    const parsed = await PostalMime.parse(message.raw);
    const from = parsed.from
      ? `${parsed.from.name || ""} <${parsed.from.address || ""}>`
      : message.headers.get("from") || message.from;
    const result = await ingest(
      token,
      {
        from,
        subject: parsed.subject || "",
        date: parsed.date || message.headers.get("date") || "",
        text: (parsed.text || htmlText(parsed.html || "")).slice(0, 20000),
      },
      "forward",
    );
    if (result === "unknown") message.setReject("Unknown Loopback address.");
  },
} satisfies ExportedHandler<Cloudflare.Env>;
