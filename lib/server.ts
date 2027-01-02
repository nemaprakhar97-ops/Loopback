import { env } from "cloudflare:workers";
import type { ExperienceReview, Interview, Session } from "./types";
import { identify } from "./auth";
import { publicResponses, syncResponses } from "./response-sharing";
import { ratedRounds } from "./ratings";
import { COMPANY_MIN, NAMED_MIN, companyStats, redactNamedPeople, viaAgency } from "./levels";
import {
  ApiError,
  enumField,
  object,
  recordId,
  textField,
  validateInterview,
  validateReview,
  reviewContext,
  type JsonObject,
} from "./backend/validation";

interface StoredRow {
  id: string;
  owner_id: string;
  payload: string;
  created_at: string;
  updated_at: string;
  process_id?: string;
}
type Handler = () => Promise<Response>;
const NO_STORE = {
  "Cache-Control": "private, no-store, max-age=0",
  Vary: "Cookie",
  "X-Content-Type-Options": "nosniff",
};
export function json(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers: NO_STORE });
}
export async function api(handler: Handler): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message }, error.status);
    // Do not expose SQL details, private payloads, or identity headers in a response.
    return json({ error: "We could not save or load this record. Please try again." }, 500);
  }
}

export function database(): D1Database {
  if (!env.DB)
    throw new ApiError(
      503,
      "The journal database is not connected yet. You can still explore the example workspace.",
    );
  return env.DB;
}

const sessions = new WeakMap<Request, Promise<Session>>();

/** The signed-in user, resolved once per request from Loopback's own session cookie. */
export function session(request: Request): Promise<Session> {
  let pending = sessions.get(request);
  if (!pending) {
    pending = identify(request).then((who): Session => {
      if (!who) return { signedIn: false, name: "Guest" };
      return {
        signedIn: true,
        userId: who.userId,
        name: who.name || who.email.split("@")[0] || "Your workspace",
        email: who.email,
        isModerator: isModeratorEmail(who.email),
      };
    });
    sessions.set(request, pending);
  }
  return pending;
}

function isModeratorEmail(email: string): boolean {
  const allowed = (env.MODERATOR_EMAILS || "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(email.trim().toLowerCase());
}

async function moderator(request: Request): Promise<boolean> {
  return Boolean((await session(request)).isModerator);
}

async function requireModerator(request: Request): Promise<void> {
  await user(request);
  if (!(await moderator(request)))
    throw new ApiError(403, "Only the project moderator can resolve community reports.");
}

export async function user(request: Request): Promise<string> {
  const identity = await session(request);
  if (!identity.signedIn || !identity.userId)
    throw new ApiError(401, "Sign in to save your private journal and contribute an experience.");
  if (identity.userId.length > 256) throw new ApiError(401, "Please sign in again.");
  return identity.userId;
}

export function sameOrigin(request: Request): void {
  const origin = request.headers.get("Origin");
  if (origin) {
    let matches = false;
    try {
      matches = new URL(origin).origin === new URL(request.url).origin;
    } catch {
      /* invalid */
    }
    if (!matches) throw new ApiError(403, "This action must be made from your Loopback workspace.");
  }
  if (request.headers.get("Sec-Fetch-Site") === "cross-site")
    throw new ApiError(403, "This action must be made from your Loopback workspace.");
}

export async function body(request: Request): Promise<JsonObject> {
  sameOrigin(request);
  if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json"))
    throw new ApiError(415, "Send this form as JSON.");
  const bytes = await readBytes(
    request,
    64 * 1024,
    "This entry is too large. Shorten the notes or timeline.",
  );
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new ApiError(400, "The form contains invalid JSON.");
  }
  return object(parsed);
}

/** Reads a request body, stopping as soon as it passes `max` bytes. */
export async function readBytes(
  request: Request,
  max: number,
  tooLarge: string,
): Promise<Uint8Array> {
  const declared = request.headers.get("Content-Length");
  if (declared && Number(declared) > max) throw new ApiError(413, tooLarge);
  if (!request.body) throw new ApiError(400, "The form is empty.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > max) {
        await reader.cancel();
        throw new ApiError(413, tooLarge);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function interview(row: StoredRow): Interview {
  return {
    ...JSON.parse(row.payload),
    id: row.id,
    isDemo: false,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
function review(row: StoredRow, viewer?: string): ExperienceReview {
  // Reviews saved before ratings-only sharing may still hold words. They are never sent.
  const {
    title: _title,
    comment: _comment,
    ...data
  } = JSON.parse(row.payload) as ExperienceReview & Record<"title" | "comment", string | undefined>;
  return {
    ...data,
    id: row.id,
    processId: viewer === row.owner_id ? row.process_id || "" : "",
    isDemo: false,
    evidence: "Self-reported",
    createdAt: row.created_at,
    mine: viewer === row.owner_id,
  };
}
export async function ownedInterview(id: string, owner: string): Promise<Interview> {
  const row = await database()
    .prepare(
      "SELECT id, owner_id, payload, created_at, updated_at FROM interviews WHERE id = ? AND owner_id = ?",
    )
    .bind(recordId(id), owner)
    .first<StoredRow>();
  if (!row) throw new ApiError(404, "This interview was not found in your journal.");
  return interview(row);
}
async function ownedReview(id: string, owner: string): Promise<StoredRow> {
  const row = await database()
    .prepare(
      "SELECT id, owner_id, process_id, payload, created_at, updated_at FROM reviews WHERE id = ? AND owner_id = ?",
    )
    .bind(recordId(id), owner)
    .first<StoredRow>();
  if (!row) throw new ApiError(404, "This review was not found in your contributions.");
  return row;
}

export async function listProcesses(request: Request): Promise<Response> {
  const owner = await user(request);
  const result = await database()
    .prepare(
      "SELECT id, owner_id, payload, created_at, updated_at FROM interviews WHERE owner_id = ? ORDER BY updated_at DESC LIMIT 1000",
    )
    .bind(owner)
    .all<StoredRow>();
  // Includes reviews a moderator hid, so nobody is asked to review the same entry twice.
  const shared = await database()
    .prepare("SELECT process_id FROM reviews WHERE owner_id = ?")
    .bind(owner)
    .all<{ process_id: string }>();
  return json({
    processes: result.results.map(interview),
    reviewed: shared.results.map((row) => row.process_id),
  });
}
export async function createProcess(request: Request): Promise<Response> {
  const owner = await user(request);
  const clean = validateInterview(await body(request));
  const db = database();
  const total = await db
    .prepare("SELECT COUNT(*) AS total FROM interviews WHERE owner_id = ?")
    .bind(owner)
    .first<{ total: number }>();
  if ((total?.total ?? 0) >= 1000)
    throw new ApiError(
      409,
      "Your journal has reached 1,000 interviews. Export and remove older records before adding more.",
    );
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await db.batch([
    db
      .prepare(
        "INSERT INTO interviews (id, owner_id, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(id, owner, JSON.stringify(clean), now, now),
    ...syncResponses(owner, [{ ...clean, id }]),
  ]);
  return json({ process: { ...clean, id, createdAt: now, updatedAt: now } }, 201);
}
export async function updateProcess(request: Request, id: string): Promise<Response> {
  const owner = await user(request);
  const changes = await body(request);
  const existing = await ownedInterview(id, owner);
  const clean = validateInterview({ ...existing, ...changes, id: existing.id });
  const now = new Date().toISOString();
  const db = database();
  await db.batch([
    db
      .prepare("UPDATE interviews SET payload = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
      .bind(JSON.stringify(clean), now, id, owner),
    ...syncResponses(owner, [{ ...clean, id }]),
  ]);
  return json({ process: { ...clean, id, createdAt: existing.createdAt, updatedAt: now } });
}
export async function deleteProcess(request: Request, id: string): Promise<Response> {
  const owner = await user(request);
  sameOrigin(request);
  await ownedInterview(id, owner);
  const db = database();
  // Batch is atomic in D1. Delete dependent reports/reviews as well as the private record.
  await db.batch([
    db
      .prepare(
        "DELETE FROM reports WHERE review_id IN (SELECT id FROM reviews WHERE process_id = ? AND owner_id = ?)",
      )
      .bind(id, owner),
    db.prepare("DELETE FROM reviews WHERE process_id = ? AND owner_id = ?").bind(id, owner),
    db.prepare("DELETE FROM response_times WHERE process_id = ? AND owner_id = ?").bind(id, owner),
    db.prepare("DELETE FROM interviews WHERE id = ? AND owner_id = ?").bind(id, owner),
  ]);
  return json({ ok: true });
}

/** One genuine contribution unlocks detailed reviews: a visible recruiter review or an approved manager review. */
async function contributed(owner?: string) {
  if (!owner) return false;
  return Boolean(
    await database()
      .prepare(
        "SELECT 1 FROM reviews WHERE owner_id = ? AND hidden = 0 UNION ALL SELECT 1 FROM manager_reviews WHERE owner = ? AND status = 'approved' LIMIT 1",
      )
      .bind(owner, owner)
      .first(),
  );
}
/**
 * Community reviews: ratings only, open to everyone. What a candidate wrote stays in
 * their private tracker (Prakhar, 2026-12-27). Named people stay hidden below NAMED_MIN
 * independent reviewers for every reader.
 */
export async function listReviews(request: Request): Promise<Response> {
  const viewer = (await session(request)).userId;
  // Thresholds are counted over every visible review, then the newest 300 are returned.
  const result = await database()
    .prepare(
      "SELECT id, owner_id, process_id, payload, created_at, updated_at FROM reviews WHERE hidden = 0 ORDER BY created_at DESC",
    )
    .all<StoredRow>();
  const reviews = redactNamedPeople(
    result.results.map((row) => ({ owner: row.owner_id, review: review(row, viewer) })),
    viewer,
  ).slice(0, 300);
  return json({ unlocked: Boolean(viewer), namedMinimum: NAMED_MIN, reviews });
}

/** Company-level hiring scores and response times. Public, so a visitor gets value before contributing. */
export async function companies(): Promise<Response> {
  const result = await database()
    .prepare(
      "SELECT id, owner_id, process_id, payload, created_at, updated_at FROM reviews WHERE hidden = 0",
    )
    .all<StoredRow>();
  return json({
    minimum: COMPANY_MIN,
    companies: companyStats(
      result.results.map((row) => ({ owner: row.owner_id, review: review(row) })),
    ),
    responses: await publicResponses(),
  });
}
/** Rounds as they appear in a shared review: no time spent and no interviewer profile links. */
const sharedRounds = (process: Interview) =>
  ratedRounds(process.rounds || []).map((r) => ({
    ...r,
    minutes: 0,
    people: r.people.map(({ linkedinUrl: _private, ...p }) => p),
  }));
export async function createReview(request: Request): Promise<Response> {
  const owner = await user(request);
  const input = await body(request);
  const clean = validateReview(input);
  const processId = recordId(input.processId);
  const process = await ownedInterview(processId, owner);
  const db = database();
  const existing = await db
    .prepare("SELECT id FROM reviews WHERE owner_id = ? AND process_id = ?")
    .bind(owner, processId)
    .first();
  if (existing)
    throw new ApiError(
      409,
      "You already shared this interview. Edit your existing contribution instead.",
    );
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const payload = {
    ...reviewContext(process),
    ...clean,
    companyHr: viaAgency(process) ? clean.companyHr : undefined,
    rounds: input.shareRounds === true ? sharedRounds(process) : [],
    period: clean.period || (process.appliedDate || now).slice(0, 7),
    isDemo: false,
    evidence: "Self-reported",
  };
  try {
    await db
      .prepare(
        "INSERT INTO reviews (id, owner_id, process_id, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(id, owner, processId, JSON.stringify(payload), now, now)
      .run();
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message))
      throw new ApiError(
        409,
        "You already shared this interview. Edit your existing contribution instead.",
      );
    throw error;
  }
  return json({ review: { ...payload, id, processId, createdAt: now, mine: true } }, 201);
}
export async function updateReview(request: Request, id: string): Promise<Response> {
  const owner = await user(request);
  const input = await body(request);
  const row = await ownedReview(id, owner);
  const existing = JSON.parse(row.payload);
  const clean = validateReview({ ...existing, ...input });
  // An explicit review edit is the only operation that refreshes its public snapshot.
  const process = await ownedInterview(row.process_id!, owner);
  const payload = {
    ...reviewContext(process),
    ...clean,
    companyHr: viaAgency(process) ? clean.companyHr : undefined,
    rounds: input.shareRounds === true ? sharedRounds(process) : [],
    period: clean.period || (process.appliedDate || row.created_at).slice(0, 7),
    isDemo: false,
    evidence: "Self-reported",
  };
  const now = new Date().toISOString();
  await database()
    .prepare("UPDATE reviews SET payload = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(JSON.stringify(payload), now, id, owner)
    .run();
  return json({
    review: { ...payload, id, processId: row.process_id, createdAt: row.created_at, mine: true },
  });
}
export async function deleteReview(request: Request, id: string): Promise<Response> {
  const owner = await user(request);
  sameOrigin(request);
  await ownedReview(id, owner);
  const db = database();
  await db.batch([
    db.prepare("DELETE FROM reports WHERE review_id = ?").bind(id),
    db.prepare("DELETE FROM reviews WHERE id = ? AND owner_id = ?").bind(id, owner),
  ]);
  return json({ ok: true });
}
export async function createReport(request: Request): Promise<Response> {
  const owner = await user(request);
  const input = await body(request);
  const reviewId = recordId(input.reviewId);
  const reason = textField(input.reason, "Report reason", 1500, 10, true);
  const db = database();
  const target = await db
    .prepare("SELECT id FROM reviews WHERE id = ? AND hidden = 0")
    .bind(reviewId)
    .first();
  if (!target) throw new ApiError(404, "The review you are reporting is no longer available.");
  const now = new Date().toISOString();
  await db
    .prepare(
      "INSERT INTO reports (id, owner_id, review_id, reason, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(owner_id, review_id) DO UPDATE SET reason = excluded.reason",
    )
    .bind(crypto.randomUUID(), owner, reviewId, reason, now)
    .run();
  return json({ ok: true }, 201);
}
export async function listReports(request: Request): Promise<Response> {
  const owner = await user(request);
  if (!(await moderator(request))) {
    const result = await database()
      .prepare(
        "SELECT id, review_id AS reviewId, reason, status, created_at AS createdAt, resolved_at AS resolvedAt FROM reports WHERE owner_id = ? ORDER BY created_at DESC LIMIT 200",
      )
      .bind(owner)
      .all();
    return json({ reports: result.results });
  }
  const result = await database()
    .prepare(
      "SELECT p.id, p.review_id, p.reason, p.status, p.created_at AS report_created_at, r.owner_id, r.process_id, r.payload, r.created_at, r.updated_at FROM reports p JOIN reviews r ON r.id = p.review_id WHERE p.status = 'pending' ORDER BY p.created_at ASC LIMIT 200",
    )
    .all<
      StoredRow & { review_id: string; reason: string; status: string; report_created_at: string }
    >();
  return json({
    reports: result.results.map((row) => ({
      id: row.id,
      reviewId: row.review_id,
      reason: row.reason,
      status: row.status,
      createdAt: row.report_created_at,
      review: review({ ...row, id: row.review_id }, owner),
    })),
  });
}

export async function resolveReport(request: Request, id: string): Promise<Response> {
  await requireModerator(request);
  const input = await body(request);
  const action = enumField(input.action, ["dismiss", "hide"] as const, "moderation action");
  const db = database();
  const report = await db
    .prepare("SELECT id, review_id, status FROM reports WHERE id = ?")
    .bind(recordId(id))
    .first<{ id: string; review_id: string; status: string }>();
  if (!report) throw new ApiError(404, "This report was not found.");
  if (report.status !== "pending")
    throw new ApiError(409, "This report has already been resolved.");
  const now = new Date().toISOString();
  if (action === "hide") {
    await db.batch([
      db
        .prepare("UPDATE reviews SET hidden = 1, updated_at = ? WHERE id = ?")
        .bind(now, report.review_id),
      db
        .prepare(
          "UPDATE reports SET status = 'hidden', resolved_at = ? WHERE review_id = ? AND status = 'pending'",
        )
        .bind(now, report.review_id),
    ]);
  } else {
    await db
      .prepare(
        "UPDATE reports SET status = 'dismissed', resolved_at = ? WHERE id = ? AND status = 'pending'",
      )
      .bind(now, id)
      .run();
  }
  return json({ ok: true });
}
// Character shingles with inverse document frequency, scoped to one profile.
function similarNotes(notes: string[]) {
  const df = new Map<string, number>();
  const docs = notes.map((note) => {
    const clean = note
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
    const grams = new Set(
      Array.from({ length: Math.max(0, clean.length - 3) }, (_, i) => clean.slice(i, i + 4)),
    );
    for (const g of grams) df.set(g, (df.get(g) || 0) + 1);
    return grams;
  });
  const weight = (g: string) => (1 + Math.log((notes.length + 1) / (1 + df.get(g)!))) ** 2;
  const norm = docs.map((gs) => Math.sqrt([...gs].reduce((a, g) => a + weight(g), 0)));
  return docs.map((gs, i) =>
    docs.some((other, j) => {
      if (j === i || !norm[i] || !norm[j]) return false;
      let dot = 0;
      for (const g of gs) if (other.has(g)) dot += weight(g);
      return dot / (norm[i] * norm[j]) >= 0.72;
    }),
  );
}
export async function managers(request: Request) {
  const db = database(),
    who = await session(request);
  if (request.method === "GET") {
    const unlocked = await contributed(who.userId);
    if (!who.userId) return json({ unlocked: false, reviews: [], mine: [], queue: [] });
    const query =
      unlocked || who.isModerator
        ? db.prepare("SELECT id,owner,profile,payload,status FROM manager_reviews ORDER BY id")
        : db
            .prepare("SELECT id,owner,profile,payload,status FROM manager_reviews WHERE owner=?")
            .bind(who.userId);
    const rows = (
      await query.all<{
        id: string;
        owner: string;
        profile: string;
        payload: string;
        status: string;
      }>()
    ).results;
    const counts = new Map<string, number>();
    for (const r of rows)
      if (r.status === "approved" || r.status === "flagged")
        counts.set(r.profile, (counts.get(r.profile) || 0) + 1);
    const flagged = new Set<string>();
    if (who.isModerator) {
      const groups = new Map<string, typeof rows>();
      for (const row of rows) {
        const group = groups.get(row.profile) || [];
        group.push(row);
        groups.set(row.profile, group);
      }
      for (const group of groups.values())
        if (group.some((r) => r.status === "pending"))
          similarNotes(group.map((r) => JSON.parse(r.payload).note)).forEach((hit, i) => {
            if (hit) flagged.add(group[i].id);
          });
    }
    // The example is for the author and the moderator. Readers get the ratings only.
    const shared = (r: (typeof rows)[number]) => ({ ...JSON.parse(r.payload), id: r.id });
    const ratings = (r: (typeof rows)[number]) => {
      const { note: _note, ...rest } = shared(r);
      return rest;
    };
    return json({
      unlocked,
      reviews: !unlocked
        ? []
        : rows
            .filter(
              (r) =>
                (r.status === "approved" || r.status === "flagged") &&
                (counts.get(r.profile) || 0) >= NAMED_MIN,
            )
            .map(ratings),
      mine: rows
        .filter((r) => r.owner === who.userId)
        .map((r) => ({ ...shared(r), status: r.status })),
      queue: who.isModerator
        ? rows
            .filter((r) => r.status === "pending" || r.status === "flagged")
            .map((r) => ({ ...shared(r), similar: flagged.has(r.id), status: r.status }))
        : [],
    });
  }
  const owner = await user(request),
    input = await body(request);
  if (input.action === "remove") {
    await db
      .prepare("DELETE FROM manager_reviews WHERE id=? AND owner=?")
      .bind(recordId(input.id), owner)
      .run();
  } else if (input.action === "approve" || input.action === "hide" || input.action === "flag") {
    if (input.action !== "flag") await requireModerator(request);
    const status =
      input.action === "approve" ? "approved" : input.action === "hide" ? "hidden" : "flagged";
    await db
      .prepare(
        input.action === "flag"
          ? "UPDATE manager_reviews SET status=? WHERE id=? AND status='approved'"
          : "UPDATE manager_reviews SET status=? WHERE id=?",
      )
      .bind(status, recordId(input.id))
      .run();
  } else {
    if (input.direct !== true)
      throw new ApiError(400, "Confirm that you reported to this manager.");
    const name = textField(input.name, "Name", 90, 2),
      company = textField(input.company, "Company", 100, 2),
      note = textField(input.note, "Example", 500, 20, true);
    const vote = enumField(input.vote, ["Yes", "Mixed", "No"], "recommendation");
    const traits = [
      "clarity",
      "feedback",
      "autonomy",
      "workload",
      "advocacy",
      "respect",
      "boundaries",
    ].map((k, i) =>
      enumField(
        i >= 4 ? (input[k] ?? "Unsure") : input[k],
        ["Usually", "Sometimes", "Rarely", "Unsure"],
        "frequency",
      ),
    );
    const profile = JSON.stringify(
      [name, company].map((x) => x.normalize("NFKC").toLowerCase().replace(/\s+/g, " ")),
    );
    if (!who.email) throw new ApiError(403, "A signed-in email is required to review a manager.");
    const hash = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(profile + "|" + who.email.trim().toLowerCase()),
    );
    const key = Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, "0")).join("");
    const result = await db
      .prepare(
        "INSERT OR IGNORE INTO manager_reviews(id,owner,profile,email_hash,payload) VALUES(?,?,?,?,?)",
      )
      .bind(
        crypto.randomUUID(),
        owner,
        profile,
        key,
        JSON.stringify({ name, company, note, vote, traits, profile }),
      )
      .run();
    if (!result.meta.changes)
      throw new ApiError(409, "You already contributed for this manager at this company.");
  }
  return json({ ok: true });
}

const areas = ["home", "journal", "analytics", "community", "managers", "prep", "about", "review"];
const actions = [
  "interview_saved",
  "time_logged",
  "recruiter_shared",
  "manager_submitted",
  "manager_search",
  "recruiter_search",
  "questions_copied",
  "draft_copied",
  "prep_changed",
  "csv_imported",
  "demo_edited",
  "individual_opened",
  "agency_opened",
  "interviewer_opened",
  "quick_saved",
  "detailed_saved",
  "checkin_replied",
  "checkin_waiting",
  "checkin_ghosted",
  "signup_prompt_shown",
  "signup_clicked",
  "signup_dismissed",
  "voice_filled",
  "voice_person_linked",
  "nudge_shown",
  "nudge_saved",
  "nudge_dismissed",
  "responses_shared",
  "responses_stopped",
];
async function fingerprint(value: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode("loopback-metrics-v1:" + value),
  );
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}
export async function beta(request: Request) {
  const db = database(),
    who = await session(request);
  const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  if (request.method === "GET") {
    await requireModerator(request);
    const days = Number(new URL(request.url).searchParams.get("days")) || 7;
    if (![1, 7, 30].includes(days)) throw new ApiError(400, "Select a valid period.");
    const start = new Date(Date.parse(today) - (days - 1) * 86400000).toISOString().slice(0, 10);
    const [totals, features, daily, feedback, inventory] = await Promise.all([
      db
        .prepare(
          "SELECT COUNT(DISTINCT browser) browsers,COUNT(DISTINCT NULLIF(account,'')) accounts, (SELECT COUNT(*) FROM (SELECT browser FROM activity_daily WHERE day>=? GROUP BY browser HAVING COUNT(DISTINCT day)>1)) returningBrowsers FROM activity_daily WHERE day>=?",
        )
        .bind(start, start)
        .first(),
      db
        .prepare(
          "SELECT feature,COUNT(DISTINCT browser) browsers,SUM(hits) hits FROM activity_daily WHERE day>=? GROUP BY feature ORDER BY browsers DESC,hits DESC",
        )
        .bind(start)
        .all(),
      db
        .prepare(
          "SELECT day,COUNT(DISTINCT browser) browsers,COUNT(DISTINCT NULLIF(account,'')) accounts FROM activity_daily WHERE day>=? GROUP BY day ORDER BY day DESC",
        )
        .bind(start)
        .all(),
      db
        .prepare(
          "SELECT id,day,feature,kind,message,done FROM beta_feedback ORDER BY done, rowid DESC LIMIT 100",
        )
        .all(),
      db
        .prepare(
          "SELECT (SELECT COUNT(*) FROM interviews) interviews,(SELECT COUNT(DISTINCT owner_id) FROM interviews) owners,(SELECT COUNT(*) FROM reviews WHERE hidden=0) reviews,(SELECT COUNT(*) FROM manager_reviews WHERE status='pending') pending,(SELECT COUNT(*) FROM beta_feedback WHERE done=0) open",
        )
        .first(),
    ]);
    return json({
      start,
      today,
      totals,
      features: features.results,
      daily: daily.results,
      feedback: feedback.results,
      inventory,
    });
  }
  if (request.method === "PATCH") {
    await requireModerator(request);
    const input = await body(request);
    if (typeof input.done !== "boolean") throw new ApiError(400, "Choose a status.");
    await db
      .prepare("UPDATE beta_feedback SET done=? WHERE id=?")
      .bind(input.done ? 1 : 0, recordId(input.id))
      .run();
    return json({ ok: true });
  }
  const input = await body(request);
  if (
    typeof input.browser !== "string" ||
    !/^[-a-f0-9]{36}$/i.test(input.browser) ||
    typeof input.feature !== "string"
  )
    throw new ApiError(400, "Invalid activity.");
  const feature = input.feature;
  const browser = await fingerprint(input.browser);
  const account = who.userId ? await fingerprint("account:" + who.userId) : "";
  if (input.kind !== undefined) {
    if (
      !areas.includes(feature) ||
      typeof input.kind !== "string" ||
      !["Issue", "Idea", "Confusing", "Helpful"].includes(input.kind) ||
      typeof input.message !== "string" ||
      input.message.trim().length < 5 ||
      input.message.length > 1200
    )
      throw new ApiError(400, "Choose a category and write 5–1,200 characters.");
    const result = await db
      .prepare(
        "INSERT INTO beta_feedback(id,day,sender,feature,kind,message) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM beta_feedback WHERE sender=? AND day=?)<8",
      )
      .bind(
        crypto.randomUUID(),
        today,
        account || browser,
        feature,
        input.kind,
        input.message.trim(),
        account || browser,
        today,
      )
      .run();
    if (!result.meta.changes)
      throw new ApiError(429, "Daily feedback limit reached. Please try tomorrow.");
    return json({ ok: true }, 201);
  }
  if (!areas.includes(feature) && !actions.includes(feature))
    throw new ApiError(400, "Unknown activity.");
  if (
    who.isModerator ||
    request.headers.get("DNT") === "1" ||
    request.headers.get("Sec-GPC") === "1"
  )
    return json({ ok: true });
  await db
    .prepare(
      "INSERT INTO activity_daily(day,browser,account,feature) VALUES(?,?,?,?) ON CONFLICT(day,browser,account,feature) DO UPDATE SET hits=hits+1 WHERE hits<500",
    )
    .bind(today, browser, account, feature)
    .run();
  return json({ ok: true });
}

/**
 * Deletes everything Loopback holds for the signed-in account: private journal,
 * shared reviews and the reports against them, manager reviews, reports the user
 * filed, email import address and waiting imports, and the sign-in record. Usage counts keyed to the account are removed too.
 */
export async function deleteAccount(request: Request): Promise<Response> {
  const owner = await user(request);
  const input = await body(request);
  if (input.confirm !== "DELETE")
    throw new ApiError(400, "Type DELETE to confirm that your account should be removed.");
  const db = database();
  const accountHash = await fingerprint("account:" + owner);
  await db.batch([
    db
      .prepare("DELETE FROM reports WHERE review_id IN (SELECT id FROM reviews WHERE owner_id = ?)")
      .bind(owner),
    db.prepare("DELETE FROM reports WHERE owner_id = ?").bind(owner),
    db.prepare("DELETE FROM reviews WHERE owner_id = ?").bind(owner),
    db.prepare("DELETE FROM response_times WHERE owner_id = ?").bind(owner),
    db.prepare("DELETE FROM response_sharing WHERE user_id = ?").bind(owner),
    db.prepare("DELETE FROM interviews WHERE owner_id = ?").bind(owner),
    db.prepare("DELETE FROM manager_reviews WHERE owner = ?").bind(owner),
    db.prepare("DELETE FROM email_imports WHERE owner_id = ?").bind(owner),
    db.prepare("DELETE FROM import_addresses WHERE user_id = ?").bind(owner),
    db.prepare("DELETE FROM voice_usage WHERE user_id = ?").bind(owner),
    db.prepare("DELETE FROM activity_daily WHERE account = ?").bind(accountHash),
    db.prepare("DELETE FROM beta_feedback WHERE sender = ?").bind(accountHash),
    db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(owner),
    db.prepare("DELETE FROM users WHERE id = ?").bind(owner),
  ]);
  return json({ ok: true });
}
