// Turns a raw email into the plain fields Loopback reads. A forwarded batch
// ("Forward as attachment" in Gmail or Outlook) carries each original email as an
// attachment; those are returned separately so each can be read on its own.
import PostalMime from "postal-mime";
import type { EmailInput } from "./email-import";

/** Most attached emails read from one forwarded batch. */
export const MAX_ATTACHED = 50;

/** Strips tags from an HTML-only email so the classifier can read its text. */
export function htmlText(html: string): string {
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

type Parsed = Awaited<ReturnType<typeof PostalMime.parse>>;
function fields(parsed: Parsed, fallbackFrom = "", fallbackDate = ""): EmailInput {
  return {
    from: parsed.from ? `${parsed.from.name || ""} <${parsed.from.address || ""}>` : fallbackFrom,
    subject: parsed.subject || "",
    date: parsed.date || fallbackDate,
    text: (parsed.text || htmlText(parsed.html || "")).slice(0, 20000),
    to: parsed.to?.[0]?.address ? `${parsed.to[0].name || ""} <${parsed.to[0].address}>` : "",
    // Only the file names are looked at, never the files.
    hasCv: parsed.attachments.some((part) =>
      /\b(cv|resume|résumé|curriculum|cover[ _-]?letter)\b|[_-](cv|resume)\b/i.test(
        (part.filename || "").replace(/\.[a-z0-9]+$/i, ""),
      ),
    ),
  };
}

export async function readEmail(
  raw: ArrayBuffer | ReadableStream | string,
  fallbackFrom = "",
  fallbackDate = "",
): Promise<{ email: EmailInput; attached: EmailInput[] }> {
  const parsed = await PostalMime.parse(raw, { forceRfc822Attachments: true });
  const attached: EmailInput[] = [];
  for (const part of parsed.attachments) {
    if (attached.length >= MAX_ATTACHED) break;
    const isEmail = part.mimeType === "message/rfc822" || /\.eml$/i.test(part.filename || "");
    if (!isEmail || !part.content) continue;
    try {
      attached.push(fields(await PostalMime.parse(part.content)));
    } catch {
      /* skip an attachment that is not a readable email */
    }
  }
  return { email: fields(parsed, fallbackFrom, fallbackDate), attached };
}
