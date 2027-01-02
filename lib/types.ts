/** Answer to a yes/no question. Empty when not sure or not asked. Yes is the good answer. */
export type Answer = "" | "Yes" | "No";
export interface Interviewer {
  name: string;
  rating: number;
  conduct: string;
  balance: string;
  /** Answers to the questions in lib/ratings.ts. */
  prepared?: Answer;
  relevant?: Answer;
  engaged?: Answer;
  /** Private: never part of a shared review. */
  linkedinUrl?: string;
}
export interface Round {
  kind: string;
  result: string;
  feedback: string;
  minutes: number;
  people: Interviewer[];
}
export const RESULTS = [
  "Awaiting decision",
  "Qualified",
  "Rejected",
  "No response",
  "On hold",
  "Withdrew",
  "Offer",
] as const;
export const QUALITY = [
  "Not recorded",
  "Not provided",
  "Generic",
  "Actionable",
  "Unclear or contradictory",
  "Did not reflect the discussion",
  "Requested, no reply",
  "Not requested",
] as const;
export const MANNERS = [
  "Not recorded",
  "Respectful",
  "Neutral",
  "Dismissive",
  "Rude or interrupted",
] as const;
export const BALANCE = [
  "Not discussed",
  "Clear boundaries",
  "Flexible hours",
  "Late hours expected",
  "Weekend work expected",
  "Unclear answer",
  "Seemed poor",
] as const;
export const KINDS = [
  "Interview",
  "HR screening",
  "Technical",
  "Case study",
  "Functional",
  "Hiring manager",
  "Leadership",
  "Panel",
  "Assignment",
] as const;
export function estimate(p: Interview) {
  return (p.extraMinutes || 0) + (p.rounds || []).reduce((a, b) => a + b.minutes, 0);
}

export type Stage =
  | "Applied"
  | "Screening"
  | "Interviewing"
  | "Assignment"
  | "Offer"
  | "Rejected"
  | "No reply"
  | "Withdrawn";
export type Channel = "Email" | "WhatsApp" | "LinkedIn" | "Referral" | "Job portal" | "Other";
export interface JournalEvent {
  id: string;
  date: string;
  title: string;
  detail: string;
  /** For imported emails: sent by a hiring system, or written by a person. */
  from?: "automated" | "person" | "you";
}
export interface Interview {
  rounds?: Round[];
  extraMinutes?: number;
  elapsedDays?: number;
  hrRating?: number;
  quality?: string;
  result?: string;
  quick?: boolean;
  source?: string;
  interviewed?: boolean;
  offered?: boolean;
  timeLog?: { activity: string; date: string; minutes: number }[];
  id: string;
  company: string;
  role: string;
  stage: Stage;
  coordinator: string;
  linkedinUrl: string;
  agency: string;
  channel: Channel;
  appliedDate: string;
  lastContact: string;
  nextUpdate: string;
  notes: string;
  events: JournalEvent[];
  isDemo?: boolean;
  createdAt?: string;
  updatedAt?: string;
}
export interface ExperienceReview {
  rounds?: Round[];
  id: string;
  processId: string;
  company: string;
  role: string;
  coordinator: string;
  linkedinUrl: string;
  agency: string;
  channel: Channel;
  period: string;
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
  outcome: Stage;
  /** Answers to the questions in lib/ratings.ts. */
  informed?: Answer;
  schedule?: Answer;
  followup?: Answer;
  /** The company's own HR, rated apart from the agency recruiter above. */
  companyHr?: CompanyHr;
  isDemo: boolean;
  evidence: "Self-reported";
  createdAt: string;
  mine?: boolean;
  /** Set when a named person in this review is hidden until enough independent reviews exist. */
  namesHidden?: boolean;
}
/** Same questions as the main HR rating. The name is optional. */
export type CompanyHr = Pick<
  ExperienceReview,
  | "coordinator"
  | "rating"
  | "promised"
  | "onTime"
  | "closure"
  | "feedback"
  | "informed"
  | "schedule"
  | "followup"
>;
export interface Session {
  signedIn: boolean;
  name: string;
  email?: string;
  userId?: string;
  isModerator?: boolean;
}
export const STAGES: Stage[] = [
  "Applied",
  "Screening",
  "Interviewing",
  "Assignment",
  "Offer",
  "Rejected",
  "No reply",
  "Withdrawn",
];
export const CHANNELS: Channel[] = [
  "Email",
  "WhatsApp",
  "LinkedIn",
  "Referral",
  "Job portal",
  "Other",
];
// "No reply" means the candidate was ghosted: the process ended in silence.
export const CLOSED_STAGES: Stage[] = ["Offer", "Rejected", "No reply", "Withdrawn"];

/** Maps the overall outcome picked in the editor to a tracker stage. */
export function stageForOutcome(outcome: string, current: Stage): Stage {
  if (outcome === "Rejected") return "Rejected";
  if (outcome === "Offer") return "Offer";
  if (outcome === "Withdrew") return "Withdrawn";
  if (outcome === "No response") return "No reply";
  if (outcome === "Choose") return current;
  // Still in progress: keep a later in-progress stage such as Assignment.
  return current === "Assignment" ? current : "Interviewing";
}
