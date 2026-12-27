// Groups tracker entries by company or by HR agency, and turns each entry's timeline
// into a short "scale": what happened, when, and how many days after the previous step.
// Pure functions, shared by the UI and tests.
import { companyKey } from "./email-import";
import { CLOSED_STAGES, type Interview, type JournalEvent } from "./types";
import { daysBetween } from "./tracker";

export interface Step {
  date: string;
  title: string;
  from?: "automated" | "person" | "you";
  /** Days since the previous step, or null for the first one. */
  gap: number | null;
}

export interface Track {
  process: Interview;
  steps: Step[];
  /** First reply after applying: days, and whether a system or a person sent it. */
  firstReply: { days: number; from?: "automated" | "person" | "you"; title: string } | null;
  /** First reply written by a person: it counts for more than an automatic one. */
  firstPersonReply: { days: number; title: string } | null;
}

/** The user's own notes about silence ("Marked as no reply") are not a reply. */
export const isReply = (step: Pick<Step, "title" | "from">) =>
  step.from !== "you" && !/^(marked as no reply|still waiting|you withdrew)$/i.test(step.title);

export interface Group {
  key: string;
  name: string;
  tracks: Track[];
  /** HR contacts named on any entry in the group. */
  people: string[];
  /** Agencies (in a company group) or companies (in an agency group). */
  others: string[];
  /** Rejections sent automatically (usually an ATS screen) and by a person. */
  rejections: { automated: number; person: number; unknown: number };
  open: number;
  latest: string;
}

const APPLIED = "Application received";
const isApplied = (title: string) => /^(Application received|You applied|Applied)$/.test(title);

/** Timeline steps for one entry, oldest first, starting with the application date. */
export function stepsFor(process: Interview): Step[] {
  const events: Pick<JournalEvent, "date" | "title" | "from">[] = [...(process.events || [])]
    .filter((event) => event.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  // Several confirmations for one application add nothing: keep the first. When the
  // user applied by email, the first automatic acknowledgement counts as a reply.
  let start = "";
  let acknowledged = false;
  const kept = events.filter((event) => {
    if (!isApplied(event.title)) return true;
    if (!start) return ((start = event.title), true);
    if (start === "You applied" && event.title === APPLIED && !acknowledged)
      return (acknowledged = true);
    return false;
  });
  if (process.appliedDate && !kept.some((event) => isApplied(event.title)))
    kept.unshift({ date: process.appliedDate, title: "Applied" });
  let previous = "";
  return kept.map((event) => {
    const step: Step = {
      date: event.date.slice(0, 10),
      title: event.title,
      from: event.from,
      gap: previous ? Math.max(0, daysBetween(previous, event.date)) : null,
    };
    previous = event.date;
    return step;
  });
}

export function trackFor(process: Interview): Track {
  const steps = stepsFor(process);
  const start = process.appliedDate || steps[0]?.date || "";
  // The first step is the application; the next one is the first reply.
  const reply = steps.slice(1).find((step) => step.date >= start && isReply(step));
  const human = steps.slice(1).find((step) => step.date >= start && step.from === "person");
  return {
    process,
    steps,
    firstReply:
      reply && start
        ? {
            days: Math.max(0, daysBetween(start, reply.date)),
            from: reply.from,
            title: reply.title,
          }
        : null,
    firstPersonReply:
      human && start
        ? { days: Math.max(0, daysBetween(start, human.date)), title: human.title }
        : null,
  };
}

const uniq = (values: string[]) => {
  const seen = new Map<string, string>();
  for (const value of values) {
    const clean = value.trim();
    if (clean && !seen.has(clean.toLowerCase())) seen.set(clean.toLowerCase(), clean);
  }
  return [...seen.values()];
};

/** Groups entries by company (matching "HSBC" and "HSBC Ltd") or by agency. */
export function groupRecords(records: Interview[], by: "company" | "agency"): Group[] {
  const groups = new Map<string, Interview[]>();
  const names = new Map<string, string>();
  for (const record of records) {
    const label = (by === "company" ? record.company : record.agency).trim();
    const key = label ? companyKey(label) || label.toLowerCase() : "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(record);
    // Show the shortest spelling: "HSBC" rather than "HSBC Bank".
    if (label && (!names.has(key) || label.length < names.get(key)!.length)) names.set(key, label);
  }
  const latestOf = (p: Interview) =>
    [p.lastContact, p.appliedDate, ...(p.events || []).map((e) => e.date)]
      .filter(Boolean)
      .sort()
      .at(-1) || "";
  return [...groups.entries()]
    .map(([key, items]) => {
      const tracks = items
        .map(trackFor)
        .sort((a, b) => latestOf(b.process).localeCompare(latestOf(a.process)));
      return {
        key: key || "none",
        name: names.get(key) || (by === "company" ? "Company not set" : "Direct, no agency"),
        tracks,
        people: uniq(items.map((p) => p.coordinator)),
        others: uniq(items.map((p) => (by === "company" ? p.agency : p.company))),
        rejections: rejectionsIn(tracks),
        open: items.filter((p) => !CLOSED_STAGES.includes(p.stage)).length,
        latest:
          tracks
            .map((t) => latestOf(t.process))
            .sort()
            .at(-1) || "",
      };
    })
    .sort((a, b) =>
      // In the agency view, entries without an agency go last.
      a.key === "none" || b.key === "none"
        ? Number(a.key === "none") - Number(b.key === "none")
        : b.latest.localeCompare(a.latest),
    );
}

/** Counts each application's rejection by who sent it. */
export function rejectionsIn(tracks: Track[]) {
  const count = { automated: 0, person: 0, unknown: 0 };
  for (const track of tracks) {
    const last = [...track.steps]
      .reverse()
      .find((step) => /^(rejection|rejected)$/i.test(step.title));
    if (last) count[last.from === "automated" || last.from === "person" ? last.from : "unknown"]++;
    else if (track.process.stage === "Rejected") count.unknown++;
  }
  return count;
}

/** Average days to the first reply (or the first reply from a person) across a group. */
export function averageFirstReply(
  tracks: Track[],
  personOnly = false,
): { days: number; count: number } | null {
  const replies = tracks
    .map((t) => (personOnly ? t.firstPersonReply : t.firstReply))
    .filter((r) => r !== null);
  if (!replies.length) return null;
  return {
    days: Math.round(replies.reduce((sum, r) => sum + r.days, 0) / replies.length),
    count: replies.length,
  };
}
