// Voice notes and people search. Audio and text are processed in memory and never
// stored or logged. Daily counters keep both inside the providers' free allowances.
// See docs/voice-notes.md.
import { env } from "cloudflare:workers";
import { ApiError, dateField, linkedInField, textField } from "./backend/validation";
import { body, database, json, ownedInterview, readBytes, sameOrigin, user } from "./server";
import { SUGGESTION_SCHEMA, cleanSuggestion, suggestionPrompt } from "./ratings";
import { viaAgency } from "./levels";
import { daysBetween } from "./tracker";
import {
  DETAILS_SCHEMA,
  MAX_TRANSCRIPT,
  cleanDetails,
  detailsPrompt,
  profileMatches,
} from "./voice";

const SPEECH_MODEL = "@cf/openai/whisper-large-v3-turbo";
const TEXT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
/** One part is up to a minute of 16 kHz mono WAV, base64 encoded. */
const MAX_PART = 2_700_000;

/** Per person per day. Minutes and notes share Cloudflare's 10,000 free neurons a day. */
export const DAILY = { minutes: 15, notes: 8, people: 10 } as const;
/** Everyone together: 30 a day stays under Brave's $5 monthly credit (about 1,000 searches). */
export const PEOPLE_TOTAL = 30;

type Kind = keyof typeof DAILY;
const today = () => new Date().toISOString().slice(0, 10);

/** Counts one use, or returns false when the limit is reached. */
async function reserve(who: string, kind: Kind, limit: number): Promise<boolean> {
  const result = await database()
    .prepare(
      "INSERT INTO voice_usage (user_id, day, kind, count) VALUES (?, ?, ?, 1) ON CONFLICT(user_id, day, kind) DO UPDATE SET count = count + 1 WHERE count < ?",
    )
    .bind(who, today(), kind, limit)
    .run();
  return Boolean(result.meta.changes);
}
async function release(who: string, kind: Kind): Promise<void> {
  await database()
    .prepare(
      "UPDATE voice_usage SET count = count - 1 WHERE user_id = ? AND day = ? AND kind = ? AND count > 0",
    )
    .bind(who, today(), kind)
    .run();
}

/** Runs a model, giving the use back if it fails. */
async function run(who: string, kind: "minutes" | "notes", model: string, input: unknown) {
  if (!env.AI)
    throw new ApiError(503, "This isn't available here yet. You can fill in the form by hand.");
  if (!(await reserve(who, kind, DAILY[kind])))
    throw new ApiError(
      429,
      "You've used today's voice notes and rating suggestions. They reset at 5:30 AM India time. You can still fill in the form by hand.",
    );
  try {
    return (await env.AI.run(model, input)) as Record<string, unknown>;
  } catch (error) {
    await release(who, kind);
    if (/neurons|daily free allocation/i.test(String((error as Error)?.message)))
      throw new ApiError(
        429,
        "Loopback's free allowance for today is used up. It resets at 5:30 AM India time. You can still fill in the form by hand.",
      );
    throw new ApiError(502, "We couldn't process that just now. Please try again.");
  }
}

/** The text model's JSON answer about the candidate's words. Counts as one note. */
async function ask(owner: string, instructions: string, words: string, schema: unknown) {
  const result = await run(owner, "notes", TEXT_MODEL, {
    messages: [
      { role: "system", content: instructions },
      { role: "user", content: words },
    ],
    response_format: { type: "json_schema", json_schema: schema },
    max_tokens: 2500,
    temperature: 0.1,
  });
  let raw = result?.response;
  if (typeof raw === "string")
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  if (!raw || typeof raw !== "object")
    throw new ApiError(502, "We couldn't pick out the details. Please try again.");
  return raw;
}

/** One part of a recording, as base64 WAV, to text. */
export async function transcribe(request: Request): Promise<Response> {
  const owner = await user(request);
  sameOrigin(request);
  // Not a type an HTML form can send, so another site can't post here.
  if (request.headers.get("Content-Type") !== "audio/wav")
    throw new ApiError(415, "Send the recording as WAV audio.");
  const audio = new TextDecoder().decode(
    await readBytes(request, MAX_PART, "This part of the recording is too long."),
  );
  // "UklGR" is "RIFF", the start of every WAV file.
  if (!audio.startsWith("UklGR")) throw new ApiError(400, "This recording can't be read.");
  const result = await run(owner, "minutes", SPEECH_MODEL, {
    audio,
    task: "transcribe",
    vad_filter: true,
    condition_on_previous_text: false,
  });
  return json({ text: typeof result?.text === "string" ? result.text.trim() : "" });
}

/** The candidate's words to tracker fields. Nothing is saved until they press save. */
export async function extract(request: Request): Promise<Response> {
  const owner = await user(request);
  const input = await body(request);
  const transcript = textField(input.text, "Your account", MAX_TRANSCRIPT, 15, true);
  // The candidate's own calendar day, which can differ from the server's by one.
  const day = dateField(input.today, "Today's date", true);
  if (Math.abs(daysBetween(today(), day)) > 1)
    throw new ApiError(400, "Check the date on your device.");
  const raw = await ask(owner, detailsPrompt(day), transcript, DETAILS_SCHEMA);
  return json({ details: cleanDetails(raw, transcript, day) });
}

/**
 * Suggested ratings from the candidate's private account of one of their own entries.
 * Nothing is stored: they check the answers and choose whether to share them.
 */
export async function suggestRatings(request: Request): Promise<Response> {
  const owner = await user(request);
  const input = await body(request);
  const process = await ownedInterview(textField(input.processId, "Interview", 100, 1), owner);
  const account = textField(input.text, "Your account", MAX_TRANSCRIPT, 15, true);
  const rounds = process.rounds || [];
  const raw = await ask(
    owner,
    suggestionPrompt(process.coordinator, rounds, viaAgency(process) ? process.company : ""),
    account,
    SUGGESTION_SCHEMA,
  );
  return json({ suggestion: cleanSuggestion(raw, rounds) });
}

/**
 * Possible LinkedIn profiles for a named person, from a web search. LinkedIn has no
 * people-search API for this and forbids scraping, so LinkedIn itself is never called.
 * Without a search key, or past a limit, the UI offers LinkedIn's own search instead.
 */
export async function findPeople(request: Request): Promise<Response> {
  const owner = await user(request);
  const input = await body(request);
  const name = textField(input.name, "Name", 100, 2);
  const company = textField(input.company, "Company", 160);
  const key = (env.BRAVE_SEARCH_KEY || "").trim();
  if (!key) return json({ searched: false, matches: [] });
  if (!(await reserve(owner, "people", DAILY.people)))
    return json({ searched: false, matches: [] });
  if (!(await reserve("*", "people", PEOPLE_TOTAL))) {
    await release(owner, "people");
    return json({ searched: false, matches: [] });
  }
  // Quotes and search operators in a name must not change the query.
  const safe = (value: string) => value.replace(/["():]/g, " ").replace(/(^|\s)-+/g, " ");
  const url = new URL("https://api.search.brave.com/res/v1/web/search");
  url.searchParams.set("q", `site:linkedin.com/in ${safe(name)} ${safe(company)}`.trim());
  url.searchParams.set("count", "10");
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json", "X-Subscription-Token": key },
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return json({ searched: false, matches: [] });
    const data = (await response.json()) as { web?: { results?: unknown } };
    return json({
      searched: true,
      matches: profileMatches(data.web?.results, name, linkedInField),
    });
  } catch {
    return json({ searched: false, matches: [] });
  }
}
