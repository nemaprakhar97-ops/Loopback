// Corrects a timeline step that an email import read wrongly, and works out again what the
// application's status should be. Pure functions, shared by the UI and tests.
import type { Interview, JournalEvent, Stage } from "./types";

/** What a step can be corrected to. The titles match those an import writes. */
export const STEP_KINDS = [
  "Application received",
  "Application under review",
  "Recruiter reached out",
  "Assessment or assignment",
  "Interview invitation",
  "Offer",
  "Rejection",
] as const;
export type StepKind = (typeof STEP_KINDS)[number];

const STAGES: [RegExp, Stage, string][] = [
  [/^(rejection|rejected)$/i, "Rejected", "Rejected"],
  [/^offer$/i, "Offer", "Offer"],
  [/^(withdrawn|you withdrew)$/i, "Withdrawn", "Withdrew"],
  [/^marked as no reply$/i, "No reply", "No response"],
  [/^interview (invitation|rescheduled)$/i, "Interviewing", ""],
  [/^assessment or assignment$/i, "Assignment", ""],
  [/^recruiter reached out$/i, "Screening", ""],
];
// Notes the user made about silence are not contact from the company.
const OWN_NOTE = /^(marked as no reply|still waiting)$/i;
const isApplication = (title: string) =>
  /^(application received|you applied|applied)$/i.test(title);

/** Status, dates and interview flag, worked out from the timeline as it is now. */
function restate(process: Interview, events: JournalEvent[]): Interview {
  const dated = [...events].sort((a, b) => a.date.localeCompare(b.date));
  const latest = dated.flatMap((e) => STAGES.filter(([title]) => title.test(e.title))).at(-1);
  const interviewed =
    Boolean(process.rounds?.length) || events.some((e) => /^interview /i.test(e.title));
  const firstApplied = dated.find((e) => isApplication(e.title))?.date.slice(0, 10) || "";
  const contact = dated
    .filter((e) => !isApplication(e.title) && e.from !== "you" && !OWN_NOTE.test(e.title))
    .at(-1);
  return {
    ...process,
    events,
    stage: latest?.[1] ?? (interviewed ? "Interviewing" : "Applied"),
    result: latest?.[2] ?? "",
    interviewed,
    offered: events.some((e) => /^offer$/i.test(e.title)),
    appliedDate:
      firstApplied && (!process.appliedDate || firstApplied < process.appliedDate)
        ? firstApplied
        : process.appliedDate,
    lastContact: contact?.date.slice(0, 10) || "",
  };
}

/** The step was something else: change it, and the status with it. */
export function correctStep(process: Interview, eventId: string, kind: StepKind): Interview {
  const events = process.events.map((e) => (e.id === eventId ? { ...e, title: kind } : e));
  return restate(process, events);
}

/** "2 days after applying" no longer holds once a step moves to another application. */
const withoutGap = (detail: string) => detail.replace(/ \d+ days? after applying\./, "");

/**
 * The step belongs to a different job at the same company. Returns the entry without it,
 * and a new entry holding only that step.
 */
export function splitStep(
  process: Interview,
  eventId: string,
  kind: StepKind,
  role: string,
): { rest: Interview; added: Omit<Interview, "id"> } | null {
  const step = process.events.find((e) => e.id === eventId);
  if (!step || process.events.length < 2) return null;
  const { id: _id, createdAt: _created, updatedAt: _updated, ...shared } = process;
  const blank = {
    ...shared,
    role,
    coordinator: step.from === "person" ? process.coordinator : "",
    linkedinUrl: step.from === "person" ? process.linkedinUrl : "",
    appliedDate: "",
    nextUpdate: "",
    notes: "",
    rounds: [],
    timeLog: [],
    extraMinutes: 0,
    elapsedDays: 0,
    hrRating: 0,
    quality: "Not recorded",
  };
  const moved = { ...step, title: kind, detail: withoutGap(step.detail) };
  const { id: _new, ...added } = restate({ ...blank, id: "" }, [moved]);
  const others = process.events.filter((e) => e.id !== eventId);
  // If the moved step gave this entry its date, take the date from what is left.
  const gaveDate = isApplication(step.title) && process.appliedDate === step.date.slice(0, 10);
  return {
    rest: restate(gaveDate ? { ...process, appliedDate: "" } : process, others),
    added,
  };
}
