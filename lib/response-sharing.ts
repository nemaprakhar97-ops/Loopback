// Stores the shared part of response times. Nothing is stored for a user who has not
// agreed: every write checks response_sharing inside the same SQL statement.
import type { Interview } from "./types";
import { ApiError } from "./backend/validation";
import { companyResponses, responseTimeFor, type CompanyResponses } from "./response-times";
import { body, database, json, user } from "./server";

/**
 * Statements that bring the shared rows of these applications up to date. Run them in the
 * same batch as the change to the tracker. Two statements, however many applications.
 */
export function syncResponses(owner: string, processes: Interview[]): D1PreparedStatement[] {
  const db = database();
  const rows = processes.flatMap((process) => {
    const time = responseTimeFor(process);
    return time ? [{ id: process.id, ...time }] : [];
  });
  return [
    db
      .prepare(
        "DELETE FROM response_times WHERE owner_id = ? AND process_id IN (SELECT value FROM json_each(?))",
      )
      .bind(owner, JSON.stringify(processes.map((p) => p.id))),
    db
      .prepare(
        "INSERT INTO response_times (process_id, owner_id, company, role, ats_days, person_days) SELECT json_extract(value, '$.id'), ?, json_extract(value, '$.company'), json_extract(value, '$.role'), json_extract(value, '$.atsDays'), json_extract(value, '$.personDays') FROM json_each(?) WHERE EXISTS (SELECT 1 FROM response_sharing WHERE user_id = ?)",
      )
      .bind(owner, JSON.stringify(rows), owner),
  ];
}

/** Whether the signed-in user shares their response times. */
export async function responseSharing(request: Request): Promise<Response> {
  const owner = await user(request);
  const row = await database()
    .prepare("SELECT consented_at FROM response_sharing WHERE user_id = ?")
    .bind(owner)
    .first<{ consented_at: string }>();
  return json({ sharing: Boolean(row) });
}

/** Turns sharing on (with consent, including applications already tracked) or off. */
export async function changeResponseSharing(request: Request): Promise<Response> {
  const owner = await user(request);
  const input = await body(request);
  const db = database();
  if (input.action === "disable") {
    await db.batch([
      db.prepare("DELETE FROM response_times WHERE owner_id = ?").bind(owner),
      db.prepare("DELETE FROM response_sharing WHERE user_id = ?").bind(owner),
    ]);
    return json({ sharing: false });
  }
  if (input.action !== "enable") throw new ApiError(400, "Choose whether to share or stop.");
  if (input.consent !== true)
    throw new ApiError(400, "Please confirm that you have seen what will be shared.");
  const rows = await db
    .prepare("SELECT id, payload FROM interviews WHERE owner_id = ? LIMIT 1000")
    .bind(owner)
    .all<{ id: string; payload: string }>();
  await db.batch([
    db
      .prepare(
        "INSERT INTO response_sharing (user_id, consented_at) VALUES (?, ?) ON CONFLICT(user_id) DO NOTHING",
      )
      .bind(owner, new Date().toISOString()),
    ...syncResponses(
      owner,
      rows.results.map((r) => ({ ...JSON.parse(r.payload), id: r.id })),
    ),
  ]);
  return json({ sharing: true });
}

/** Public company averages. Owners are used only to count candidates and never leave here. */
export async function publicResponses(): Promise<CompanyResponses[]> {
  const rows = await database()
    .prepare("SELECT owner_id, company, role, ats_days, person_days FROM response_times")
    .all<{
      owner_id: string;
      company: string;
      role: string;
      ats_days: number | null;
      person_days: number | null;
    }>();
  return companyResponses(
    rows.results.map((r) => ({
      owner: r.owner_id,
      company: r.company,
      role: r.role,
      atsDays: r.ats_days,
      personDays: r.person_days,
    })),
  );
}
