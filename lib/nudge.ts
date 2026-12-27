// The "how did it go?" pop-up: which tracked interviews still need a review, and how a
// quick answer is recorded. Pure functions, shared by the UI and tests.
import { BALANCE, MANNERS, QUALITY, type Interview, type Interviewer, type Round } from "./types";
import { addDays, SNOOZE_DAYS } from "./tracker";

const NOTES_LIMIT = 10000;

/** Per interview: "never" to stop asking, or the date to ask again. Kept in this browser. */
export type NudgeMemory = Record<string, string>;

export const askLater = (today: string) => addDays(today, SNOOZE_DAYS);

/** True once an interview took place or was arranged. Applications alone are never asked about. */
const hadInterview = (p: Interview) =>
  p.interviewed === true ||
  p.stage === "Interviewing" ||
  (p.stage === "Offer" && p.interviewed !== false) ||
  !!p.rounds?.length;

/** The candidate already named or rated someone who interviewed them. */
export const hasInterviewer = (p: Interview) =>
  !!p.rounds?.some((r) => r.people.some((m) => m.name.trim() || m.rating > 0));

// The date it was added says nothing when old applications are imported, so it comes last.
const latest = (p: Interview) => p.lastContact || p.appliedDate || (p.createdAt || "").slice(0, 10);

/** Interviews to ask about: those with no interviewer recorded first, then the most recent. */
export function interviewsToReview(
  records: Interview[],
  reviewed: string[],
  memory: NudgeMemory,
  today: string,
): Interview[] {
  return records
    .filter((p) => {
      if (p.isDemo || !hadInterview(p) || reviewed.includes(p.id)) return false;
      const until = memory[p.id];
      return !until || (until !== "never" && until <= today);
    })
    .sort(
      (a, b) =>
        Number(hasInterviewer(a)) - Number(hasInterviewer(b)) || latest(b).localeCompare(latest(a)),
    );
}

export const blankInterviewer = (): Interviewer => ({
  name: "",
  rating: 0,
  conduct: MANNERS[0],
  balance: BALANCE[0],
});

/** The changes to save for a quick answer, or null when nothing was filled in. */
export function recordAnswer(
  process: Interview,
  people: Interviewer[],
  story: string,
  today: string,
): Pick<Interview, "rounds" | "notes" | "quick" | "interviewed"> | null {
  const met = people
    .map((m) => ({ ...m, name: m.name.trim() }))
    .filter((m) => m.name || m.rating > 0 || m.conduct !== MANNERS[0]);
  const said = story.trim();
  if (!met.length && !said) return null;
  const rounds = [...(process.rounds || [])];
  if (met.length) {
    // A round logged without people is the one being described; otherwise add a round.
    const blank = rounds.findLastIndex(
      (r) => !r.people.some((m) => m.name.trim() || m.rating > 0 || m.conduct !== MANNERS[0]),
    );
    const result: Record<string, string> = {
      Rejected: "Rejected",
      "No reply": "No response",
      Offer: "Offer",
      Withdrawn: "Withdrew",
    };
    const added: Round = {
      kind: "Interview",
      minutes: 0,
      feedback: QUALITY[0],
      result: result[process.stage] || "Awaiting decision",
      people: met,
    };
    if (blank >= 0) rounds[blank] = { ...rounds[blank], people: met };
    else rounds.push(added);
  }
  const notes = said
    ? [process.notes, `How it went, ${today}\n${said}`].filter(Boolean).join("\n\n")
    : process.notes;
  return {
    rounds,
    // Earlier notes are never cut to make room for a new one.
    notes: notes.slice(0, Math.max(NOTES_LIMIT, process.notes.length)),
    quick: met.length ? false : process.quick,
    interviewed: true,
  };
}
