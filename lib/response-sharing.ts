// Stores the shared part of response times. It counts automatically, but nothing
// is stored before the user was shown the notice in their tracker, or after they turned it
// off: every write checks response_sharing inside the same SQL statement.
import type { Interview } from "./types";
import { enumField } from "./backend/validation";
import { companyResponses, responseTimeFor, type CompanyResponses } from "./response-times";
import { body, database, json, user } from "./server";

/**
 * Statements that bring the shared rows of these applications up to date. Run them in the
 * same batch as the change to the tracker. An entry saved under the owner's own name (a
 * misread email) is never shared. Two statements, however many applications.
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
        "INSERT INTO response_times (process_id, owner_id, company, role, ats_days, person_days) SELECT json_extract(value, '$.id'), ?, json_extract(value, '$.company'), json_extract(value, '$.role'), json_extract(value, '$.atsDays'), json_extract(value, '$.personDays') FROM json_each(?) WHERE EXISTS (SELECT 1 FROM response_sharing WHERE user_id = ? AND stopped = 0) AND NOT EXISTS (SELECT 1 FROM users WHERE id = ? AND name <> '' AND lower(trim(name)) = lower(trim(json_extract(value, '$.company'))))",
      )
      .bind(owner, JSON.stringify(rows), owner, owner),
  ];
}

async function sharingStatus(owner: string) {
  const row = await database()
    .prepare("SELECT stopped FROM response_sharing WHERE user_id = ?")
    .bind(owner)
    .first<{ stopped: number }>();
  return { sharing: row?.stopped === 0, noticed: Boolean(row) };
}

/** Whether the signed-in user's waiting times count, and whether they were told. */
export async function responseSharing(request: Request): Promise<Response> {
  return json(await sharingStatus(await user(request)));
}

/**
 * "start": the tracker is showing the notice for the first time, so counting begins,
 * including applications already tracked. It never overrides a user who turned it off.
 * "disable" removes the user's share at once; "enable" turns it on again.
 */
export async function changeResponseSharing(request: Request): Promise<Response> {
  const owner = await user(request);
  const input = await body(request);
  const action = enumField(input.action, ["start", "enable", "disable"] as const, "action");
  const db = database();
  const now = new Date().toISOString();
  if (action === "disable") {
    await db.batch([
      db.prepare("DELETE FROM response_times WHERE owner_id = ?").bind(owner),
      db
        .prepare(
          "INSERT INTO response_sharing (user_id, consented_at, stopped) VALUES (?, ?, 1) ON CONFLICT(user_id) DO UPDATE SET stopped = 1",
        )
        .bind(owner, now),
    ]);
    return json({ sharing: false, noticed: true });
  }
  const rows = await db
    .prepare("SELECT id, payload FROM interviews WHERE owner_id = ? LIMIT 1000")
    .bind(owner)
    .all<{ id: string; payload: string }>();
  await db.batch([
    db
      .prepare(
        "INSERT INTO response_sharing (user_id, consented_at) VALUES (?, ?) ON CONFLICT(user_id) DO " +
          (action === "enable" ? "UPDATE SET stopped = 0" : "NOTHING"),
      )
      .bind(owner, now),
    ...syncResponses(
      owner,
      rows.results.map((r) => ({ ...JSON.parse(r.payload), id: r.id })),
    ),
  ]);
  return json(await sharingStatus(owner));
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
