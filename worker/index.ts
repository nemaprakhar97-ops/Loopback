import app from "vinext/server/fetch-handler";
import { addressExists, ingest, isAutoForwarded, markAutoForward } from "../lib/imports";
import { readEmail } from "../lib/mail-parse";
import { SCRIPT_MARK } from "../lib/gmail-script";
import { canonicalRedirect } from "../lib/canonical";

/** Largest email Loopback will read: Gmail sends bigger batches as Drive links anyway. */
const MAX_EMAIL_BYTES = 25 * 1024 * 1024;

export default {
  ...app,
  fetch(request, env, ctx) {
    return canonicalRedirect(request) ?? app.fetch!(request, env, ctx);
  },
  /**
   * Cloudflare Email Routing sends every email for the inbound domain here.
   * The local part of the address is the user's private token. The email is read
   * in memory, reduced to a few facts, and never stored or forwarded anywhere.
   * A batch of past emails forwarded as attachments is read one email at a time.
   */
  async email(message: ForwardableEmailMessage): Promise<void> {
    const token = message.to.split("@")[0]?.toLowerCase() || "";
    if (!(await addressExists(token))) {
      message.setReject("Unknown Loopback address.");
      return;
    }
    if (message.rawSize > MAX_EMAIL_BYTES) {
      message.setReject("Message too large for Loopback. Forward fewer emails at a time.");
      return;
    }
    const { email, attached } = await readEmail(
      message.raw,
      message.headers.get("from") || message.from,
      message.headers.get("date") || "",
    );
    if (!attached.length) {
      const result = await ingest(token, email, "forward");
      // A filter or rule forwarded it: show the user that automatic forwarding works.
      if (
        result !== "confirmation" &&
        result !== "unknown" &&
        (isAutoForwarded(message.headers) || email.text.trimStart().startsWith(SCRIPT_MARK))
      )
        await markAutoForward(token);
      return;
    }
    for (const original of attached) await ingest(token, original, "forward");
  },
} satisfies ExportedHandler<Cloudflare.Env>;
