// Email import: private forwarding addresses, the review queue, and accepting an
// import into the tracker. See docs/email-import.md for the privacy design.
import { env } from "cloudflare:workers";
import type { Interview } from "./types";
import {
  ApiError,
  recordId,
  textField,
  validateInterview,
  type JsonObject,
} from "./backend/validation";
import { body, database, json, user } from "./server";
import { syncResponses } from "./response-sharing";
import {
  applyImport,
  checkedDraft,
  classifyEmail,
  forwardingConfirmation,
  matchProcess,
  newProcessFromImport,
  type Confirmation,
  type EmailInput,
  type ImportDraft,
} from "./email-import";

/** Imports waiting longer than this are deleted unseen. */
export const PENDING_DAYS = 30;
/** Most emails one address accepts in a day, and most waiting imports per user. */
export const DAILY_LIMIT = 500;
export const PENDING_LIMIT = 500;
const CONFIRMATION_HOURS = 48;
/** Dropped (not job-related) emails in one day that suggest all mail is being forwarded. */
export const FORWARD_ALL_SIGNAL = 15;
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return "lb-" + Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}
const inboundDomain = () => (env.INBOUND_DOMAIN || "").trim().toLowerCase();
const addressFor = (token: string) => (inboundDomain() ? `${token}@${inboundDomain()}` : "");

async function sha(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

interface AddressRow {
  user_id: string;
  token: string;
  consented_at: string;
  confirmation: string | null;
  confirmation_at: string | null;
  day: string;
  day_count: number;
  ignored_count: number;
  auto_forward_at: string | null;
}
interface ImportRow {
  id: string;
  via: string;
  payload: string;
  created_at: string;
}

async function purge(owner: string): Promise<void> {
  const db = database();
  const cutoff = new Date(Date.now() - PENDING_DAYS * 86400000).toISOString();
  const confirmCutoff = new Date(Date.now() - CONFIRMATION_HOURS * 3600000).toISOString();
  await db.batch([
    db
      .prepare("DELETE FROM email_imports WHERE owner_id = ? AND created_at < ?")
      .bind(owner, cutoff),
    db
      .prepare(
        "UPDATE import_addresses SET confirmation = NULL, confirmation_at = NULL WHERE user_id = ? AND confirmation_at < ?",
      )
      .bind(owner, confirmCutoff),
  ]);
}

/** The signed-in user's import settings and waiting imports. */
export async function listImports(request: Request): Promise<Response> {
  const owner = await user(request);
  await purge(owner);
  const db = database();
  const row = await db
    .prepare("SELECT * FROM import_addresses WHERE user_id = ?")
    .bind(owner)
    .first<AddressRow>();
  const rows = await db
    .prepare(
      "SELECT id, via, payload, created_at FROM email_imports WHERE owner_id = ? ORDER BY created_at DESC LIMIT ?",
    )
    .bind(owner, PENDING_LIMIT)
    .all<ImportRow>();
  return json({
    ready: Boolean(inboundDomain()),
    address: row ? addressFor(row.token) : "",
    // The token lets the Send to Loopback buttons add imports before the domain is live.
    key: row ? row.token : "",
    enabledAt: row?.consented_at || "",
    forwardAll: Boolean(
      row &&
      row.day === new Date().toISOString().slice(0, 10) &&
      row.ignored_count >= FORWARD_ALL_SIGNAL,
    ),
    // Set when an email arrived through a filter or rule, not forwarded by hand.
    autoForwardAt: row?.auto_forward_at || "",
    confirmation: row?.confirmation ? (JSON.parse(row.confirmation) as Confirmation) : null,
    // Oldest email first, so an application is added before its rejection updates it.
    imports: rows.results
      .map((r) => ({
        ...checkedDraft(JSON.parse(r.payload) as ImportDraft),
        id: r.id,
        via: r.via,
        receivedAt: r.created_at,
      }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.receivedAt.localeCompare(b.receivedAt)),
  });
}

/** Turns email import on (with consent), gives a new address, or turns it off. */
export async function changeAddress(request: Request): Promise<Response> {
  const owner = await user(request);
  const input = await body(request);
  const action = input.action;
  const db = database();
  if (action === "disable") {
    await db.batch([
      db.prepare("DELETE FROM import_addresses WHERE user_id = ?").bind(owner),
      db.prepare("DELETE FROM email_imports WHERE owner_id = ?").bind(owner),
    ]);
    return json({ ok: true, address: "" });
  }
  if (action !== "enable" && action !== "reset")
    throw new ApiError(
      400,
      "Choose whether to turn email import on, change the address or turn it off.",
    );
  if (action === "enable" && input.consent !== true)
    throw new ApiError(400, "Please confirm that you have read what Loopback reads and keeps.");
  const existing = await db
    .prepare("SELECT token FROM import_addresses WHERE user_id = ?")
    .bind(owner)
    .first<{ token: string }>();
  if (action === "reset" && !existing) throw new ApiError(404, "Email import is not turned on.");
  if (action === "enable" && existing)
    return json({ address: addressFor(existing.token), key: existing.token });
  const token = newToken();
  const now = new Date().toISOString();
  if (existing)
    await db
      .prepare(
        "UPDATE import_addresses SET token = ?, confirmation = NULL, confirmation_at = NULL WHERE user_id = ?",
      )
      .bind(token, owner)
      .run();
  else
    await db
      .prepare("INSERT INTO import_addresses (user_id, token, consented_at) VALUES (?, ?, ?)")
      .bind(owner, token, now)
      .run();
  return json({ address: addressFor(token), key: token }, existing ? 200 : 201);
}

/** Clears a shown forwarding confirmation once the user has used it. */
export async function clearConfirmation(request: Request): Promise<Response> {
  const owner = await user(request);
  await body(request);
  await database()
    .prepare(
      "UPDATE import_addresses SET confirmation = NULL, confirmation_at = NULL WHERE user_id = ?",
    )
    .bind(owner)
    .run();
  return json({ ok: true });
}

/** Cheap check before an email is parsed, so unknown addresses cost nothing. */
export async function addressExists(token: string): Promise<boolean> {
  if (!/^lb-[a-z0-9]{8,40}$/.test(token)) return false;
  return Boolean(
    await database().prepare("SELECT 1 FROM import_addresses WHERE token = ?").bind(token).first(),
  );
}

/**
 * Headers that mail services add when a filter or rule forwards an email by itself
 * (Gmail: X-Forwarded-To / X-Forwarded-For; Outlook redirect and others: Resent-*).
 * A hand-forwarded email has none of them.
 */
export function isAutoForwarded(headers: { get(name: string): string | null }): boolean {
  return ["x-forwarded-to", "x-forwarded-for", "resent-from", "resent-to"].some((name) =>
    Boolean(headers.get(name)),
  );
}

/** Note the time an automatically forwarded email arrived. Nothing else is kept. */
export async function markAutoForward(token: string): Promise<void> {
  if (!/^lb-[a-z0-9]{8,40}$/.test(token)) return;
  await database()
    .prepare("UPDATE import_addresses SET auto_forward_at = ? WHERE token = ?")
    .bind(new Date().toISOString(), token)
    .run();
}

export type IngestResult =
  "stored" | "duplicate" | "ignored" | "confirmation" | "unknown" | "limit";

/**
 * Reads one email that arrived at a private address (by forwarding, or from a
 * Send to Loopback button). Keeps only the extracted facts. Never stores the body.
 */
export async function ingest(
  token: string,
  email: EmailInput,
  via: "forward" | "button",
): Promise<IngestResult> {
  if (!/^lb-[a-z0-9]{8,40}$/.test(token)) return "unknown";
  const db = database();
  const row = await db
    .prepare("SELECT * FROM import_addresses WHERE token = ?")
    .bind(token)
    .first<AddressRow>();
  if (!row) return "unknown";
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const count = row.day === day ? row.day_count : 0;
  if (count >= DAILY_LIMIT) return "limit";
  const ignored = row.day === day ? row.ignored_count : 0;
  await db
    .prepare(
      "UPDATE import_addresses SET day = ?, day_count = ?, ignored_count = ? WHERE user_id = ?",
    )
    .bind(day, count + 1, ignored, row.user_id)
    .run();
  if (via === "forward") {
    const confirmation = forwardingConfirmation(email);
    if (confirmation) {
      await db
        .prepare(
          "UPDATE import_addresses SET confirmation = ?, confirmation_at = ? WHERE user_id = ?",
        )
        .bind(JSON.stringify(confirmation), now.toISOString(), row.user_id)
        .run();
      return "confirmation";
    }
  }
  // The user's own address, to recognise applications they sent (with their CV).
  const self = await db
    .prepare("SELECT email FROM users WHERE id = ?")
    .bind(row.user_id)
    .first<{ email: string }>();
  const draft = classifyEmail(email, now, self?.email || "");
  if (!draft) {
    // Only a count is kept, so the app can warn about forwarding all mail.
    await db
      .prepare("UPDATE import_addresses SET ignored_count = ignored_count + 1 WHERE user_id = ?")
      .bind(row.user_id)
      .run();
    return "ignored";
  }
  const pending = await db
    .prepare("SELECT COUNT(*) AS total FROM email_imports WHERE owner_id = ?")
    .bind(row.user_id)
    .first<{ total: number }>();
  if ((pending?.total ?? 0) >= PENDING_LIMIT) return "limit";
  const fingerprint = await sha(
    [row.user_id, draft.kind, draft.senderDomain, draft.subject, email.date].join("\n"),
  );
  const result = await db
    .prepare(
      "INSERT INTO email_imports (id, owner_id, fingerprint, via, payload, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(owner_id, fingerprint) DO NOTHING",
    )
    .bind(
      crypto.randomUUID(),
      row.user_id,
      fingerprint,
      via,
      JSON.stringify(draft),
      now.toISOString(),
    )
    .run();
  return result.meta?.changes === 0 ? "duplicate" : "stored";
}

/**
 * Public endpoint for the Gmail add-on and Outlook add-in. The private key is the
 * only credential: it can add an email to that user's review queue and nothing else.
 * It cannot read, change or delete anything.
 */
export async function inbound(request: Request): Promise<Response> {
  const input = await body(request);
  const key = typeof input.key === "string" ? input.key.trim().toLowerCase() : "";
  const str = (value: unknown, max: number) =>
    typeof value === "string" ? value.slice(0, max) : "";
  const email: EmailInput = {
    from: str(input.from, 320),
    subject: str(input.subject, 500),
    date: str(input.date, 80),
    text: str(input.text, 20000),
  };
  if (!email.from || !email.subject)
    throw new ApiError(400, "The email's sender and subject are needed.");
  const result = await ingest(key, email, "button");
  if (result === "unknown")
    throw new ApiError(
      404,
      "This Loopback key was not found. Copy it again from Loopback → Email import.",
    );
  if (result === "limit")
    throw new ApiError(429, "Too many emails today. Review the waiting imports in Loopback first.");
  return json({
    result,
    message:
      result === "ignored"
        ? "This does not look like an email about a job application, so nothing was saved."
        : result === "duplicate"
          ? "Already sent to Loopback."
          : "Sent to Loopback. Review it under Email import.",
  });
}

async function ownedImport(id: string, owner: string): Promise<ImportDraft> {
  const row = await database()
    .prepare("SELECT payload FROM email_imports WHERE id = ? AND owner_id = ?")
    .bind(recordId(id), owner)
    .first<{ payload: string }>();
  if (!row) throw new ApiError(404, "This import was not found. It may have been handled already.");
  return checkedDraft(JSON.parse(row.payload) as ImportDraft);
}

/**
 * Accepts an import: adds it to a matching application (or the one the user picked),
 * or creates a new one. The import itself is then deleted.
 */
export async function handleImport(request: Request, id: string): Promise<Response> {
  const input = await body(request);
  if (input.action === "dismiss") return dismissImport(request, id);
  if (input.action !== "accept")
    throw new ApiError(400, "Choose whether to add or dismiss this import.");
  return acceptImport(request, id, input);
}

async function acceptImport(request: Request, id: string, input: JsonObject): Promise<Response> {
  const owner = await user(request);
  const draft = await ownedImport(id, owner);
  // The user may correct the company and role before accepting.
  const edited: ImportDraft = {
    ...draft,
    company: input.company === undefined ? draft.company : textField(input.company, "Company", 160),
    role: input.role === undefined ? draft.role : textField(input.role, "Role", 160),
  };
  if (!edited.company.trim())
    throw new ApiError(400, "Add the company name first. The email doesn't say it clearly.");
  const db = database();
  const rows = await db
    .prepare(
      "SELECT id, payload, created_at, updated_at FROM interviews WHERE owner_id = ? LIMIT 1000",
    )
    .bind(owner)
    .all<{ id: string; payload: string; created_at: string; updated_at: string }>();
  const records: Interview[] = rows.results.map((r) => ({
    ...JSON.parse(r.payload),
    id: r.id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
  const target =
    input.processId === "new"
      ? undefined
      : input.processId
        ? records.find((r) => r.id === recordId(input.processId))
        : matchProcess(records, edited);
  if (input.processId && input.processId !== "new" && !target)
    throw new ApiError(404, "This interview was not found in your journal.");
  const now = new Date().toISOString();
  if (target) {
    const clean = validateInterview(applyImport(target, edited));
    await db.batch([
      db
        .prepare("UPDATE interviews SET payload = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
        .bind(JSON.stringify(clean), now, target.id, owner),
      ...syncResponses(owner, [{ ...clean, id: target.id }]),
      db.prepare("DELETE FROM email_imports WHERE id = ? AND owner_id = ?").bind(id, owner),
    ]);
    return json({
      process: { ...clean, id: target.id, createdAt: target.createdAt, updatedAt: now },
      created: false,
    });
  }
  if (records.length >= 1000)
    throw new ApiError(
      409,
      "Your journal has reached 1,000 interviews. Remove older records first.",
    );
  const clean = validateInterview(newProcessFromImport(edited));
  const processId = crypto.randomUUID();
  await db.batch([
    db
      .prepare(
        "INSERT INTO interviews (id, owner_id, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(processId, owner, JSON.stringify(clean), now, now),
    ...syncResponses(owner, [{ ...clean, id: processId }]),
    db.prepare("DELETE FROM email_imports WHERE id = ? AND owner_id = ?").bind(id, owner),
  ]);
  return json(
    { process: { ...clean, id: processId, createdAt: now, updatedAt: now }, created: true },
    201,
  );
}

/**
 * "dismiss-all" clears the waiting list. "accept-all" adds every waiting import, oldest email first, each to its best-matching
 * application or a new one. Imports with no company are left for the user to check.
 */
export async function acceptAll(request: Request): Promise<Response> {
  const owner = await user(request);
  const input = await body(request);
  const db = database();
  if (input.action === "dismiss-all") {
    await db.prepare("DELETE FROM email_imports WHERE owner_id = ?").bind(owner).run();
    return json({ ok: true });
  }
  if (input.action !== "accept-all") throw new ApiError(400, "Choose what to do with the imports.");
  const pending = await db
    .prepare("SELECT id, payload FROM email_imports WHERE owner_id = ? LIMIT ?")
    .bind(owner, PENDING_LIMIT)
    .all<{ id: string; payload: string }>();
  // Optional: only these imports (one company's group), and the user's corrections.
  const only = Array.isArray(input.ids)
    ? new Set(input.ids.slice(0, PENDING_LIMIT).map((id) => recordId(id)))
    : null;
  const edits =
    input.edits && typeof input.edits === "object" && !Array.isArray(input.edits)
      ? (input.edits as JsonObject)
      : {};
  const corrected = (id: string, draft: ImportDraft): ImportDraft => {
    const edit = edits[id];
    if (!edit || typeof edit !== "object" || Array.isArray(edit)) return draft;
    const change = edit as JsonObject;
    return {
      ...draft,
      company:
        change.company === undefined ? draft.company : textField(change.company, "Company", 160),
      role: change.role === undefined ? draft.role : textField(change.role, "Role", 160),
    };
  };
  const chosen = pending.results.filter((r) => !only || only.has(r.id));
  const drafts = chosen
    .map((r) => ({
      id: r.id,
      draft: corrected(r.id, checkedDraft(JSON.parse(r.payload) as ImportDraft)),
    }))
    .filter((item) => item.draft.company.trim())
    .sort((a, b) => a.draft.date.localeCompare(b.draft.date));
  const rows = await db
    .prepare(
      "SELECT id, payload, created_at, updated_at FROM interviews WHERE owner_id = ? LIMIT 1000",
    )
    .bind(owner)
    .all<{ id: string; payload: string; created_at: string; updated_at: string }>();
  const records: Interview[] = rows.results.map((r) => ({
    ...JSON.parse(r.payload),
    id: r.id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
  const created = new Set<string>();
  const changed = new Set<string>();
  const done: string[] = [];
  const now = new Date().toISOString();
  for (const { id, draft } of drafts) {
    const target = matchProcess(records, draft);
    if (target) {
      const next = {
        ...validateInterview(applyImport(target, draft)),
        id: target.id,
        createdAt: target.createdAt,
        updatedAt: now,
      };
      records[records.indexOf(target)] = next;
      changed.add(target.id);
    } else {
      if (records.length >= 1000) break;
      const id = crypto.randomUUID();
      records.push({
        ...validateInterview(newProcessFromImport(draft)),
        id,
        createdAt: now,
        updatedAt: now,
      });
      created.add(id);
    }
    done.push(id);
  }
  const statements: D1PreparedStatement[] = [];
  for (const record of records) {
    if (!created.has(record.id) && !changed.has(record.id)) continue;
    const { id, createdAt: _c, updatedAt: _u, ...payload } = record;
    statements.push(
      created.has(id)
        ? db
            .prepare(
              "INSERT INTO interviews (id, owner_id, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
            )
            .bind(id, owner, JSON.stringify(payload), now, now)
        : db
            .prepare(
              "UPDATE interviews SET payload = ?, updated_at = ? WHERE id = ? AND owner_id = ?",
            )
            .bind(JSON.stringify(payload), now, id, owner),
    );
  }
  const touched = records.filter((r) => created.has(r.id) || changed.has(r.id));
  if (touched.length) statements.push(...syncResponses(owner, touched));
  for (const id of done)
    statements.push(
      db.prepare("DELETE FROM email_imports WHERE id = ? AND owner_id = ?").bind(id, owner),
    );
  for (let i = 0; i < statements.length; i += 100) await db.batch(statements.slice(i, i + 100));
  return json({
    added: done.length,
    created: created.size,
    updated: [...changed].filter((id) => !created.has(id)).length,
    left: chosen.length - done.length,
    processes: touched,
  });
}

async function dismissImport(request: Request, id: string): Promise<Response> {
  const owner = await user(request);
  await ownedImport(id, owner);
  await database()
    .prepare("DELETE FROM email_imports WHERE id = ? AND owner_id = ?")
    .bind(id, owner)
    .run();
  return json({ ok: true });
}
