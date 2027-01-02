// Recruiter and HR agency scorecards for the "Do they follow up?" page.
//
// Every number here is computed from reviews the server has already filtered:
// a named recruiter's reviews arrive with the name removed until NAMED_MIN
// independent accounts have reviewed them (see lib/levels.ts), so a review
// without a name or LinkedIn URL never forms an individual profile here.
import { HR_QUESTIONS, tally, type HrQuestion } from "./ratings";
import { hrSides } from "./levels";
import type { ExperienceReview } from "./types";

export type RecruiterKind = "individual" | "agency";

export interface Meter {
  id: "on-time" | "closure" | "feedback" | "useful" | HrQuestion;
  label: string;
  /** Plain-language question the meter answers, for screen readers and tooltips. */
  question: string;
  yes: number;
  no: number;
}

export interface Sentiment {
  /** Reviews rated 4 or 5. */
  positive: number;
  /** Reviews rated 3. */
  mixed: number;
  /** Reviews rated 1 or 2. */
  negative: number;
  total: number;
}

export interface RecruiterProfile {
  kind: RecruiterKind;
  key: string;
  name: string;
  /** Agency or employer for an individual; a short description for an agency. */
  context: string;
  reviews: ExperienceReview[];
  sentiment: Sentiment;
  meters: Meter[];
}

const norm = (value: string) =>
  (value || "").normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");

/** Groups an individual by LinkedIn profile when given, otherwise by name and employer. */
export function individualKey(review: ExperienceReview) {
  const url = (review.linkedinUrl || "").toLowerCase().replace(/\/$/, "");
  if (url) return url;
  if (!norm(review.coordinator)) return "";
  return norm(review.coordinator) + "|" + norm(review.agency || review.company);
}

export function agencyKey(review: ExperienceReview) {
  return norm(review.agency);
}

const NO_FEEDBACK = ["None", "Requested, no reply"];

/** Yes/no meters. Each counts only the reviews where the question applies. */
export function meters(reviews: ExperienceReview[]): Meter[] {
  const count = (items: ExperienceReview[], yes: (r: ExperienceReview) => boolean) => {
    const y = items.filter(yes).length;
    return { yes: y, no: items.length - y };
  };
  const promised = reviews.filter((r) => r.promised === "yes" && r.onTime !== "not-applicable");
  const finished = reviews.filter((r) => r.closure !== "ongoing");
  const asked = reviews.filter((r) => r.feedback !== "Not requested");
  const gave = asked.filter((r) => !NO_FEEDBACK.includes(r.feedback));
  return [
    {
      id: "on-time",
      label: "Replies on time",
      question: "When an update was promised, did it arrive on time?",
      ...count(promised, (r) => r.onTime === "yes"),
    },
    {
      id: "closure",
      label: "Tells you the outcome",
      question: "When the process ended, was the candidate told, or left in silence?",
      ...count(finished, (r) => r.closure === "yes"),
    },
    {
      id: "feedback",
      label: "Shares feedback",
      question: "When feedback was expected or asked for, was any given?",
      ...count(asked, (r) => !NO_FEEDBACK.includes(r.feedback)),
    },
    {
      id: "useful",
      label: "Feedback is useful",
      question: "When feedback was given, was it specific enough to act on?",
      ...count(gave, (r) => r.feedback === "Actionable"),
    },
    ...HR_QUESTIONS.map((q) => ({
      id: q.id,
      label: q.label,
      question: q.ask,
      ...tally(reviews.map((r) => r[q.id])),
    })),
  ];
}

export function sentiment(reviews: ExperienceReview[]): Sentiment {
  const rated = reviews.filter((r) => r.rating >= 1);
  return {
    positive: rated.filter((r) => r.rating >= 4).length,
    mixed: rated.filter((r) => r.rating === 3).length,
    negative: rated.filter((r) => r.rating <= 2).length,
    total: rated.length,
  };
}

/** Whole-number shares that always add up to 100 when there is at least one rating. */
export function shares(s: Sentiment) {
  if (!s.total) return { positive: 0, mixed: 0, negative: 0 };
  const positive = Math.round((s.positive * 100) / s.total);
  const negative = Math.round((s.negative * 100) / s.total);
  return { positive, negative, mixed: Math.max(0, 100 - positive - negative) };
}

/** Builds one scorecard per recruiter or agency, most-reviewed first. */
export function recruiterProfiles(
  reviews: ExperienceReview[],
  kind: RecruiterKind,
): RecruiterProfile[] {
  const groups = new Map<string, { name: string; context: string; reviews: ExperienceReview[] }>();
  for (const review of reviews.flatMap(hrSides)) {
    const key = kind === "agency" ? agencyKey(review) : individualKey(review);
    if (!key) continue;
    const group = groups.get(key) || {
      name:
        kind === "agency"
          ? review.agency.trim()
          : review.coordinator.trim() || "Recruiter (name not given)",
      context: review.agency || review.company,
      reviews: [],
    };
    if (!group.reviews.some((r) => r.id === review.id)) group.reviews.push(review);
    groups.set(key, group);
  }
  return [...groups.entries()]
    .map(([key, g]) => {
      const companies = new Set(g.reviews.map((r) => norm(r.company)).filter(Boolean)).size;
      return {
        kind,
        key,
        ...g,
        context:
          kind === "agency"
            ? `HR agency · hiring for ${companies} ${companies === 1 ? "company" : "companies"}`
            : g.context,
        sentiment: sentiment(g.reviews),
        meters: meters(g.reviews),
      };
    })
    .sort((a, b) => b.reviews.length - a.reviews.length || a.name.localeCompare(b.name));
}

/** Hash route for a profile's detail page, such as #recruiters/individual/<key>. */
export function profileHash(kind: RecruiterKind, key: string) {
  return "#recruiters/" + kind + "/" + encodeURIComponent(key);
}

/** Reads a profile route back. Returns null for any other hash. */
export function parseProfileHash(hash: string): { kind: RecruiterKind; key: string } | null {
  const match = /^#?recruiters\/(individual|agency)\/(.+)$/.exec(hash);
  if (!match) return null;
  try {
    return { kind: match[1] as RecruiterKind, key: decodeURIComponent(match[2]) };
  } catch {
    return null;
  }
}
