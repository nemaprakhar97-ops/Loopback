// How long companies take to answer, from tracked applications. Two separate numbers:
//
// - ATS rejection: days from applying to an automatic rejection. The hiring system's
//   speed, not a recruiter's.
// - HR communication: days from applying to the first message written by a person.
//
// Pure functions, shared by the server, the UI and tests. Only the company, the role and
// the day counts ever leave a private tracker, and only while the owner leaves it on.
import { companyKey } from "./email-import";
import { isReply, stepsFor } from "./groups";
import { daysBetween } from "./tracker";
import type { Interview } from "./types";

/** Longer waits are almost certainly a wrong date or a mismatched email. */
export const MAX_DAYS = 730;
const NO_ROLE = "Role not stated";

export interface ResponseTime {
  company: string;
  /** Empty when the role is not known: it still counts for the company. */
  role: string;
  atsDays: number | null;
  personDays: number | null;
}

const isRejection = (title: string) => /\breject(ed|ion)\b/i.test(title);
const isApplication = (title: string) =>
  /^(application received|you applied|applied)$/i.test(title);
const keyOf = (value: string) =>
  companyKey(value) || value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
const roleKey = (value: string) =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, " ")
    .trim();

/** False for words an import leaves when the email named no company. */
const isCompany = (name: string) =>
  Boolean(name) && !/^(unknown company|(do[\s_-]*not|no)[\s_-]*reply|client of .*)$/i.test(name);
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What one application adds to its company's response times, or null when nothing can be measured. */
export function responseTimeFor(process: Interview): ResponseTime | null {
  const company = process.company.trim();
  if (process.isDemo || !isCompany(company)) return null;
  // A misread email can leave a recruiter's name where the company should be.
  if (process.coordinator && sameName(company, process.coordinator)) return null;
  const steps = stepsFor(process);
  const start = process.appliedDate || steps.find((s) => isApplication(s.title))?.date;
  if (!start) return null;
  const after = steps.filter((s) => s.date >= start && !isApplication(s.title));
  const within = (date?: string) => {
    if (!date) return null;
    const days = daysBetween(start, date);
    return days <= MAX_DAYS ? days : null;
  };
  const person = after.find((s) => s.from === "person");
  const auto = after.find((s) => s.from === "automated" && isRejection(s.title));
  // Once a person has been in touch, or an interview took place, an automatic
  // rejection only delivers a person's decision. It is not an ATS screen.
  const screened = auto && !process.interviewed && !(person && person.date <= auto.date);
  const atsDays = screened ? within(auto.date) : null;
  const personDays = within(person?.date);
  if (atsDays === null && personDays === null) return null;
  const role = process.role.trim();
  return { company, role: role === NO_ROLE ? "" : role, atsDays, personDays };
}

/** True for a rejected application that cannot be measured (no date, or sender not known). */
export function unmeasuredRejection(process: Interview): boolean {
  const rejected =
    process.stage === "Rejected" || (process.events || []).some((e) => isRejection(e.title));
  return rejected && !responseTimeFor(process);
}

/** One application in the owner's private "From your tracker" list. */
export interface OwnWait {
  process: Interview;
  time: ResponseTime | null;
  /** Days since applying, while nobody has answered. */
  waiting: number | null;
  /** A rejection that needs a date or a sender from the user before it can be measured. */
  fix: { appliedDate: boolean; sender: boolean; rejectedDate: boolean } | null;
}

/** The user's own applications: ones to fix first, then answers, then the longest waits. */
export function ownWaits(processes: Interview[], today: string): OwnWait[] {
  const rank = (w: OwnWait) => (w.fix ? 0 : w.time ? 1 : 2);
  return processes
    .filter((p) => !p.isDemo && isCompany(p.company.trim()))
    .flatMap((process): OwnWait[] => {
      const time = responseTimeFor(process);
      if (time) return [{ process, time, waiting: null, fix: null }];
      const steps = stepsFor(process);
      if (unmeasuredRejection(process)) {
        const rejection = steps.find((s) => isRejection(s.title));
        const applied = process.appliedDate || steps.some((s) => isApplication(s.title));
        const fix = {
          appliedDate: !applied,
          sender: !rejection?.from,
          rejectedDate: !rejection,
        };
        return [{ process, time, waiting: null, fix: fix.appliedDate || fix.sender ? fix : null }];
      }
      const replied = steps.some((s) => !isApplication(s.title) && isReply(s));
      if (process.stage !== "Applied" || replied || !process.appliedDate) return [];
      const days = daysBetween(process.appliedDate, today);
      return days >= 0 ? [{ process, time, waiting: days, fix: null }] : [];
    })
    .sort((a, b) => rank(a) - rank(b) || (b.waiting ?? 0) - (a.waiting ?? 0));
}

export interface RejectionFix {
  /** "none": the email was not a rejection at all. */
  sender: "automated" | "person" | "none";
  appliedDate: string;
  rejectedDate: string;
}

/** Applies the user's correction to one entry. */
export function fixRejection(process: Interview, fix: RejectionFix): Interview {
  const rejections = process.events.filter((e) => isRejection(e.title));
  if (fix.sender === "none") {
    const first = rejections.map((e) => e.date.slice(0, 10)).sort()[0] || "";
    return {
      ...process,
      stage: "Applied",
      result: "",
      appliedDate: fix.appliedDate || process.appliedDate || first,
      events: process.events.map((e) =>
        isRejection(e.title) ? { ...e, title: "Application received" } : e,
      ),
    };
  }
  const from = fix.sender;
  const events = process.events.map((e) => (isRejection(e.title) ? { ...e, from } : e));
  if (!rejections.length && fix.rejectedDate)
    events.push({
      id: crypto.randomUUID(),
      date: fix.rejectedDate,
      title: "Rejected",
      detail: "",
      from,
    });
  return { ...process, appliedDate: fix.appliedDate || process.appliedDate, events };
}

export interface Average {
  days: number;
  /** Different candidates behind the number. */
  candidates: number;
}
export interface Responses {
  candidates: number;
  ats: Average | null;
  person: Average | null;
}
export interface RoleResponses extends Responses {
  role: string;
}
export interface CompanyResponses extends Responses {
  key: string;
  company: string;
  roles: RoleResponses[];
}

export interface OwnedResponse extends ResponseTime {
  owner: string;
}

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** Up to this many days, a single candidate's wait is given in whole weeks. */
const WEEKS_UP_TO = 42;
const HALF_MONTH = 15.2;

/**
 * With one candidate the "average" is that person's own wait. Only a rounded figure is
 * published, so an employer can't match an exact number of days to one application.
 */
function coarse(days: number) {
  return days <= WEEKS_UP_TO
    ? Math.max(1, Math.ceil(days / 7)) * 7
    : Math.round(Math.round(days / HALF_MONTH) * HALF_MONTH);
}

/** Every candidate counts once: their own applications are averaged first. */
function average(rows: OwnedResponse[], pick: (r: OwnedResponse) => number | null): Average | null {
  const byOwner = new Map<string, number[]>();
  for (const row of rows) {
    const days = pick(row);
    if (days !== null) byOwner.set(row.owner, [...(byOwner.get(row.owner) || []), days]);
  }
  if (!byOwner.size) return null;
  const days = Math.round(mean([...byOwner.values()].map(mean)));
  return { days: byOwner.size === 1 ? coarse(days) : days, candidates: byOwner.size };
}

function summarise(rows: OwnedResponse[]): Responses {
  return {
    candidates: new Set(rows.map((r) => r.owner)).size,
    ats: average(rows, (r) => r.atsDays),
    person: average(rows, (r) => r.personDays),
  };
}

function groupBy<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    if (!k) continue;
    const group = groups.get(k);
    if (group) group.push(row);
    else groups.set(k, [row]);
  }
  return groups;
}

/** The most used spelling; the shortest one on a tie ("HSBC" rather than "HSBC Bank"). */
function spelling(values: string[]) {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  return [...counts].sort(
    (a, b) => b[1] - a[1] || a[0].length - b[0].length || a[0].localeCompare(b[0]),
  )[0][0];
}

const mostCandidates = (a: Responses, b: Responses) => b.candidates - a.candidates;

/** One summary per company, with a line per role. Most candidates first. */
export function companyResponses(rows: OwnedResponse[]): CompanyResponses[] {
  return [...groupBy(rows, (r) => keyOf(r.company))]
    .map(([key, items]) => ({
      key,
      company: spelling(items.map((r) => r.company)),
      ...summarise(items),
      roles: [...groupBy(items, (r) => roleKey(r.role)).values()]
        .map((same) => ({ role: spelling(same.map((r) => r.role)), ...summarise(same) }))
        .sort((a, b) => mostCandidates(a, b) || a.role.localeCompare(b.role)),
    }))
    .sort((a, b) => mostCandidates(a, b) || a.company.localeCompare(b.company));
}

/** Matches a company's review scores to its response times, whatever the spelling. */
export const responseKey = keyOf;

/** "12 days", "2 months", "2.5 months". */
export function waitText(days: number): string {
  if (days === 0) return "Same day";
  if (days < 45) return `${days} ${days === 1 ? "day" : "days"}`;
  return `${Math.round((days / 30.4) * 2) / 2} months`;
}

/** An average in words. A single candidate's figure is rounded: "Within 2 weeks", "About 2 months". */
export function averageText({ days, candidates }: Average): string {
  if (candidates > 1) return waitText(days);
  if (days > WEEKS_UP_TO) return `About ${waitText(days)}`;
  return `Within ${days / 7} ${days === 7 ? "week" : "weeks"}`;
}
