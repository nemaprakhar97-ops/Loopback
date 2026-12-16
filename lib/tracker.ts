// Ghosting detection: find processes where the candidate is waiting on a reply,
// and record their answer as tracker data. Pure functions, shared by UI and tests.
import { CLOSED_STAGES, type Interview } from "./types";

/** Days without contact before a process with no promised date is flagged. */
export const QUIET_DAYS = 14;
/** Days to wait when the candidate chooses "not yet". */
export const SNOOZE_DAYS = 3;

export interface CheckIn {
  process: Interview;
  /** "promised": a promised update date has passed. "quiet": no contact for QUIET_DAYS. */
  reason: "promised" | "quiet";
  /** Days since the promised date, or since the last contact. */
  days: number;
}

const DAY = 86400000;
const toTime = (date: string) => Date.parse(date.slice(0, 10) + "T12:00:00Z");
export const daysBetween = (from: string, to: string) =>
  Math.round((toTime(to) - toTime(from)) / DAY);
export const addDays = (date: string, days: number) =>
  new Date(toTime(date) + days * DAY).toISOString().slice(0, 10);

/** Open processes that need a "did they reply?" answer, most overdue first. */
export function checkIns(records: Interview[], today: string): CheckIn[] {
  const result: CheckIn[] = [];
  for (const process of records) {
    if (CLOSED_STAGES.includes(process.stage)) continue;
    if (process.nextUpdate) {
      const days = daysBetween(process.nextUpdate, today);
      if (days >= 1) result.push({ process, reason: "promised", days });
      continue;
    }
    const since = process.lastContact || process.appliedDate;
    if (!since) continue;
    const days = daysBetween(since, today);
    // An application with no reply at all is normal; only flag once an interview happened.
    if (days >= QUIET_DAYS && (process.interviewed || process.stage !== "Applied"))
      result.push({ process, reason: "quiet", days });
  }
  return result.sort((a, b) => b.days - a.days);
}

export type CheckInAnswer = "replied" | "waiting" | "ghosted";

/** Applies the candidate's answer and records it on the private timeline. */
export function answerCheckIn(process: Interview, answer: CheckInAnswer, today: string): Interview {
  const since = process.lastContact || process.appliedDate || today;
  const waited = Math.max(0, daysBetween(since, today));
  const event = (title: string, detail: string) => ({
    id: crypto.randomUUID(),
    date: today,
    title,
    detail,
  });
  if (answer === "replied")
    return {
      ...process,
      lastContact: today,
      nextUpdate: "",
      events: [
        ...process.events,
        event(
          "They replied",
          `Reply recorded ${waited} day${waited === 1 ? "" : "s"} after the previous contact.`,
        ),
      ],
    };
  if (answer === "waiting") {
    const next = addDays(today, SNOOZE_DAYS);
    return {
      ...process,
      nextUpdate: next,
      events: [
        ...process.events,
        event("Still waiting", `No reply yet. Checking again on ${next}.`),
      ],
    };
  }
  return {
    ...process,
    stage: "No reply",
    result: "No response",
    nextUpdate: "",
    events: [
      ...process.events,
      event(
        "Marked as no reply",
        `No reply ${waited} day${waited === 1 ? "" : "s"} after the last contact.`,
      ),
    ],
  };
}

/** A short, polite follow-up the candidate can paste into email, LinkedIn or WhatsApp. */
export function followUpMessage(process: Interview): string {
  const greeting = process.coordinator ? `Hi ${process.coordinator.split(" ")[0]},` : "Hello,";
  return [
    greeting,
    "",
    `I hope you're doing well. I wanted to follow up on my application for the ${process.role} role at ${process.company}. Could you share an update on the next steps or the timeline for a decision?`,
    "",
    "Thank you for your time.",
  ].join("\n");
}
