import {
  KINDS,
  QUALITY,
  RESULTS,
  MANNERS,
  BALANCE,
  CHANNELS,
  STAGES,
  type Answer,
  type CompanyHr,
  type Channel,
  type Interview,
  type JournalEvent,
  type Stage,
} from "../types";
import { HR_QUESTIONS, PERSON_QUESTIONS, type Question } from "../ratings";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type JsonObject = Record<string, unknown>;
export function object(value: unknown): JsonObject {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new ApiError(400, "Please provide a JSON object.");
  return value as JsonObject;
}

export function textField(
  value: unknown,
  name: string,
  max: number,
  min = 0,
  multiline = false,
): string {
  if (value === undefined || value === null) value = "";
  if (typeof value !== "string") throw new ApiError(400, `${name} must be text.`);
  const cleaned = value.trim();
  if (cleaned.length < min || cleaned.length > max)
    throw new ApiError(
      400,
      `${name} must contain ${min ? `${min}–` : "no more than "}${max} characters.`,
    );
  if (
    (multiline ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/).test(
      cleaned,
    )
  )
    throw new ApiError(400, `${name} contains unsupported characters.`);
  return cleaned;
}

export function enumField<T extends string>(
  value: unknown,
  allowed: readonly T[],
  name: string,
): T {
  if (typeof value !== "string" || !allowed.includes(value as T))
    throw new ApiError(400, `Choose a valid ${name}.`);
  return value as T;
}

export function dateField(value: unknown, name: string, required = false): string {
  const candidate = textField(value, name, 10, required ? 10 : 0);
  if (!candidate && !required) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(candidate))
    throw new ApiError(400, `${name} must use YYYY-MM-DD.`);
  const parsed = new Date(`${candidate}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== candidate)
    throw new ApiError(400, `${name} must be a real calendar date.`);
  return candidate;
}

function eventDate(value: unknown): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return dateField(value, "Timeline date", true);
  const candidate = textField(value, "Timeline date", 40, 20);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(candidate))
    throw new ApiError(400, "Timeline date must be an ISO date or timestamp.");
  // Verify the calendar portion too: Date parsing alone silently repairs 30 February.
  dateField(candidate.slice(0, 10), "Timeline date", true);
  const parsed = new Date(candidate);
  if (Number.isNaN(parsed.getTime()))
    throw new ApiError(400, "Timeline date must be a valid timestamp.");
  return parsed.toISOString();
}

export function linkedInField(value: unknown): string {
  const candidate = textField(value, "LinkedIn URL", 500);
  if (!candidate) return "";
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new ApiError(400, "Enter a full HTTPS LinkedIn profile URL.");
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    !(url.hostname === "linkedin.com" || url.hostname.endsWith(".linkedin.com"))
  )
    throw new ApiError(400, "Use an HTTPS linkedin.com profile URL.");
  const match = url.pathname.match(/^\/in\/([^/]+)\/?$/i);
  if (!match) throw new ApiError(400, "Use a LinkedIn person profile URL containing /in/.");
  let slug: string;
  try {
    slug = decodeURIComponent(match[1]);
  } catch {
    throw new ApiError(400, "The LinkedIn profile URL is invalid.");
  }
  if (!slug || slug.length > 200 || /[\s/\\?#\u0000-\u001f]/.test(slug))
    throw new ApiError(400, "The LinkedIn profile URL is invalid.");
  return `https://www.linkedin.com/in/${encodeURIComponent(slug.toLowerCase())}`;
}

export function recordId(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{8,80}$/.test(value))
    throw new ApiError(400, "The record identifier is invalid.");
  return value;
}

function numeric(v: unknown, max: number) {
  if (v == null) return 0;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > max)
    throw new ApiError(400, "Invalid number or rating.");
  return v;
}
/** The yes/no answers that were given; unanswered questions are left out. */
function answerFields<Id extends string>(from: JsonObject, questions: readonly Question<Id>[]) {
  const given: { [K in Id]?: Answer } = {};
  for (const { id, label } of questions)
    if (from[id]) given[id] = enumField(from[id], ["Yes", "No"] as const, label);
  return given;
}
function roundList(raw: unknown) {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length > 30) throw new ApiError(400, "Enter up to 30 rounds.");
  return raw.map((row) => {
    const r = object(row);
    if (!Array.isArray(r.people) || r.people.length > 12)
      throw new ApiError(400, "Enter up to 12 interviewers per round.");
    return {
      kind: enumField(r.kind, KINDS, "round"),
      result: enumField(r.result, RESULTS, "result"),
      feedback: enumField(r.feedback, QUALITY, "feedback"),
      minutes: numeric(r.minutes, 10080),
      people: r.people.map((item) => {
        const p = object(item);
        return {
          name: textField(p.name, "Interviewer", 100),
          rating: numeric(p.rating, 5),
          conduct: enumField(p.conduct, MANNERS, "conduct"),
          balance: enumField(p.balance, BALANCE, "work-life balance"),
          ...answerFields(p, PERSON_QUESTIONS),
          ...(p.linkedinUrl ? { linkedinUrl: linkedInField(p.linkedinUrl) } : {}),
        };
      }),
    };
  });
}

export function validateInterview(raw: unknown): Omit<Interview, "id" | "createdAt" | "updatedAt"> {
  const body = object(raw);
  if (body.isDemo)
    throw new ApiError(
      400,
      "Example interviews stay in the example workspace. Add a real interview to your journal.",
    );
  const log = body.timeLog ?? [];
  if (!Array.isArray(log) || log.length > 400)
    throw new ApiError(400, "Up to 400 time entries per application.");
  const timeLog = log.map((v) => {
    const t = object(v);
    if (
      typeof t.minutes !== "number" ||
      !Number.isInteger(t.minutes) ||
      t.minutes < 1 ||
      t.minutes > 1440
    )
      throw new ApiError(400, "Enter 1–1440 minutes.");
    return {
      minutes: t.minutes,
      date: dateField(t.date, "Activity date", true),
      activity: textField(t.activity, "Activity", 50, 1),
    };
  });
  const rawEvents = body.events ?? [];
  if (!Array.isArray(rawEvents) || rawEvents.length > 100)
    throw new ApiError(400, "An interview can have up to 100 timeline entries.");
  const events: JournalEvent[] = rawEvents.map((entry) => {
    const item = object(entry);
    return {
      id: item.id ? recordId(item.id) : crypto.randomUUID(),
      date: eventDate(item.date),
      title: textField(item.title, "Timeline title", 160, 1),
      detail: textField(item.detail, "Timeline detail", 2000, 0, true),
      ...(item.from === "automated" || item.from === "person" || item.from === "you"
        ? { from: item.from }
        : {}),
    };
  });
  if (new Set(events.map((event) => event.id)).size !== events.length)
    throw new ApiError(400, "Timeline entries must have unique identifiers.");
  return {
    rounds: roundList(body.rounds),
    quick: body.quick === true,
    extraMinutes: numeric(body.extraMinutes, 60000),
    elapsedDays: numeric(body.elapsedDays, 3650),
    hrRating: numeric(body.hrRating, 5),
    quality: enumField(body.quality ?? QUALITY[0], QUALITY, "feedback"),
    result: body.result ? enumField(body.result, RESULTS, "outcome") : "",
    source: textField(body.source, "Application source", 80),
    timeLog,
    interviewed:
      (Array.isArray(body.rounds) && body.rounds.length > 0) || body.stage === "Interviewing"
        ? true
        : typeof body.interviewed === "boolean"
          ? body.interviewed
          : undefined,
    offered: body.stage === "Offer" || body.offered === true,
    company: textField(body.company, "Company", 160, 1),
    role: textField(body.role, "Role", 160, 1),
    stage: enumField(body.stage ?? "Applied", STAGES, "stage"),
    coordinator: textField(body.coordinator, "Coordinator", 160),
    linkedinUrl: linkedInField(body.linkedinUrl),
    agency: textField(body.agency, "Agency", 160),
    channel: enumField(body.channel ?? "Email", CHANNELS, "communication channel"),
    appliedDate: dateField(body.appliedDate, "Application date"),
    lastContact: dateField(body.lastContact, "Last contact date"),
    nextUpdate: dateField(body.nextUpdate, "Next update date"),
    notes: textField(body.notes, "Private notes", 10000, 0, true),
    events,
    isDemo: false,
  };
}

export interface ReviewInput {
  rating: number;
  promised: "yes" | "no";
  onTime: "yes" | "no" | "not-applicable";
  closure: "yes" | "no" | "ongoing";
  feedback:
    | "Actionable"
    | "Generic"
    | "None"
    | "Not requested"
    | "Disputed"
    | "Unclear"
    | "Requested, no reply";
  informed?: Answer;
  schedule?: Answer;
  followup?: Answer;
  period: string;
  companyHr?: CompanyHr;
}

function hrFields(body: JsonObject) {
  if (
    typeof body.rating !== "number" ||
    !Number.isInteger(body.rating) ||
    body.rating < 1 ||
    body.rating > 5
  )
    throw new ApiError(400, "Choose a communication rating from 1 to 5.");
  const promised = enumField(body.promised, ["yes", "no"] as const, "update promise");
  return {
    rating: body.rating,
    promised,
    onTime:
      promised === "no"
        ? "not-applicable"
        : enumField(body.onTime, ["yes", "no", "not-applicable"] as const, "update timing"),
    closure: enumField(body.closure, ["yes", "no", "ongoing"] as const, "process closure"),
    feedback: enumField(
      body.feedback,
      [
        "Actionable",
        "Generic",
        "None",
        "Not requested",
        "Disputed",
        "Unclear",
        "Requested, no reply",
      ] as const,
      "feedback category",
    ),
    // Ratings only: words sent with a review are never stored with it.
    ...answerFields(body, HR_QUESTIONS),
  };
}

export function validateReview(raw: unknown): ReviewInput {
  const body = object(raw);
  // Optional. An empty value means the company's own HR was not rated.
  const own = body.companyHr == null ? null : object(body.companyHr);
  return {
    ...hrFields(body),
    period: textField(body.period, "Interview period", 40),
    ...(own && {
      companyHr: { coordinator: textField(own.coordinator, "HR name", 160), ...hrFields(own) },
    }),
  };
}

export function reviewContext(process: Interview): {
  company: string;
  role: string;
  coordinator: string;
  linkedinUrl: string;
  agency: string;
  channel: Channel;
  outcome: Stage;
} {
  return {
    company: process.company,
    role: process.role,
    coordinator: process.coordinator,
    linkedinUrl: process.linkedinUrl,
    agency: process.agency,
    channel: process.channel,
    outcome: process.stage,
  };
}
