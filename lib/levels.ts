// Loopback's three review levels and the rules for what each level may show.
//
// 1. Company: aggregate hiring experience. Public to everyone once enough
//    independent accounts have shared a review.
// 2. Recruiter and HR agency: communication, ghosting and feedback.
// 3. Interviewer and reporting manager: conduct, leadership and culture.
//
// A named individual (recruiter, interviewer or manager) is shown once NAMED_MIN
// independent accounts have reviewed them. Below that, the review still counts
// towards the company, but the person's name and profile link are removed on the
// server before anything leaves the database.
//
// Launch phase (Prakhar, 2026-12-27): every shared review shows from the first one,
// so both minimums are 1. The plan is to go back to 5 for people (and 3 for company
// scores) once there are enough reviews. Raise the two numbers below to do that: the
// server and the wording on the review pages follow. The manager page's own text
// (app/managers/page-content.json) and the privacy policy need the same change.
import type { ExperienceReview } from "./types";

/** Independent accounts needed before a named person's ratings are shown. Planned: 5. */
export const NAMED_MIN: number = 1;
/** Independent accounts needed before a company's aggregate is published. Planned: 3. */
export const COMPANY_MIN: number = 1;

export const norm = (value: string) =>
  (value || "").normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");

/** Groups a recruiter by LinkedIn profile when given, otherwise by name and employer. */
export function recruiterKey(
  review: Pick<ExperienceReview, "linkedinUrl" | "coordinator" | "agency" | "company">,
) {
  const url = (review.linkedinUrl || "").toLowerCase().replace(/\/$/, "");
  if (url) return "in:" + url;
  if (!norm(review.coordinator)) return "";
  return "name:" + norm(review.coordinator) + "|" + norm(review.agency || review.company);
}

export function interviewerKey(name: string, company: string) {
  return norm(name) ? norm(name) + "|" + norm(company) : "";
}

/** True when the HR contact works for an agency, not for the hiring company. */
export const viaAgency = (x: { agency: string; company: string }) =>
  !!norm(x.agency) && norm(x.agency) !== norm(x.company);

/** The company's own HR from an agency application, as a review of its own. */
export function companySide(review: ExperienceReview): ExperienceReview | null {
  if (!viaAgency(review) || !review.companyHr) return null;
  const { companyHr, informed: _i, schedule: _s, followup: _f, rounds: _r, ...shared } = review;
  // The channel was the agency recruiter's.
  return { ...shared, agency: "", linkedinUrl: "", channel: "Other", ...companyHr };
}

/** Each HR rating in a review with the person or team it is about. */
export function hrSides(review: ExperienceReview): ExperienceReview[] {
  const { companyHr: _, ...main } = review;
  const side = companySide(review);
  return side ? [main, side] : [main];
}

export interface OwnedReview {
  owner: string;
  review: ExperienceReview;
}

function distinctOwners(rows: OwnedReview[], keysOf: (r: ExperienceReview) => string[]) {
  const owners = new Map<string, Set<string>>();
  for (const { owner, review } of rows)
    for (const key of new Set(keysOf(review)))
      if (key) owners.set(key, (owners.get(key) || new Set()).add(owner));
  return (key: string) => owners.get(key)?.size || 0;
}

/**
 * Removes the names of people with fewer than `min` independent reviewers.
 * A viewer always sees the names in their own reviews.
 */
export function redactNamedPeople(
  rows: OwnedReview[],
  viewer?: string,
  min = NAMED_MIN,
): ExperienceReview[] {
  const recruiterCount = distinctOwners(rows, (r) => hrSides(r).map(recruiterKey));
  const interviewerCount = distinctOwners(rows, (r) =>
    (r.rounds || []).flatMap((round) => round.people.map((p) => interviewerKey(p.name, r.company))),
  );
  return rows.map(({ owner, review }) => {
    if (viewer && owner === viewer) return review;
    const key = recruiterKey(review);
    const recruiterShown = !key || recruiterCount(key) >= min;
    let hidden = !recruiterShown;
    const side = companySide(review);
    const sideKey = side && recruiterKey(side);
    const sideShown = !sideKey || recruiterCount(sideKey) >= min;
    if (!sideShown) hidden = true;
    const rounds = (review.rounds || []).map((round) => ({
      ...round,
      people: round.people.map((p) => {
        const k = interviewerKey(p.name, review.company);
        if (!k || interviewerCount(k) >= min) return p;
        hidden = true;
        return { ...p, name: "" };
      }),
    }));
    return {
      ...review,
      ...(recruiterShown ? {} : { coordinator: "", linkedinUrl: "" }),
      ...(sideShown || !review.companyHr
        ? {}
        : { companyHr: { ...review.companyHr, coordinator: "" } }),
      rounds,
      ...(hidden ? { namesHidden: true } : {}),
    };
  });
}

export interface CompanyStats {
  company: string;
  reviews: number;
  contributors: number;
  /** Average rating of the company's own HR, 1–5. Agency recruiters are not counted. */
  rating: number;
  /** Share of finished processes where the candidate was told the decision. */
  decisionRate: number | null;
  /** Share of finished processes that ended in silence. */
  silenceRate: number | null;
  /** Share of promised updates that arrived on time. */
  onTimeRate: number | null;
  /** Share of candidates who asked for or expected feedback and got some. */
  feedbackRate: number | null;
}

const rate = (values: boolean[]) =>
  values.length ? values.filter(Boolean).length / values.length : null;

/** Company-level aggregates from shared reviews. Companies below `min` contributors are left out. */
export function companyStats(rows: OwnedReview[], min = COMPANY_MIN): CompanyStats[] {
  const groups = new Map<string, OwnedReview[]>();
  for (const { owner, review } of rows) {
    // An agency recruiter's conduct is not the company's: only its own HR counts.
    const own = viaAgency(review) ? companySide(review) : review;
    const key = norm(review.company);
    if (key && own) groups.set(key, [...(groups.get(key) || []), { owner, review: own }]);
  }
  const result: CompanyStats[] = [];
  for (const items of groups.values()) {
    const contributors = new Set(items.map((i) => i.owner)).size;
    if (contributors < min) continue;
    const reviews = items.map((i) => i.review);
    const finished = reviews.filter((r) => r.closure !== "ongoing");
    const promised = reviews.filter((r) => r.promised === "yes" && r.onTime !== "not-applicable");
    const askedFeedback = reviews.filter((r) => r.feedback !== "Not requested");
    result.push({
      company: reviews[0].company,
      reviews: reviews.length,
      contributors,
      rating: Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10,
      decisionRate: rate(finished.map((r) => r.closure === "yes")),
      silenceRate: rate(finished.map((r) => r.closure === "no")),
      onTimeRate: rate(promised.map((r) => r.onTime === "yes")),
      feedbackRate: rate(
        askedFeedback.map((r) => !["None", "Requested, no reply"].includes(r.feedback)),
      ),
    });
  }
  return result.sort(
    (a, b) => b.contributors - a.contributors || a.company.localeCompare(b.company),
  );
}
