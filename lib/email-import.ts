// Email import: turns one recruitment email into a small set of facts, and applies
// those facts to the private tracker. Pure functions, shared by the Worker and tests.
// The email body is only read here; nothing in this file stores it.
import type { Interview, Stage } from "./types";

export type ImportKind =
  | "applied"
  | "review"
  | "outreach"
  | "assessment"
  | "interview"
  | "rescheduled"
  | "hold"
  | "offer"
  | "rejected"
  | "withdrawn";

/** What Loopback keeps from an email until the user accepts or dismisses it. */
export interface ImportDraft {
  kind: ImportKind;
  company: string;
  role: string;
  /** Job portal or applicant tracking system, such as Workday or Naukri. Empty if unknown. */
  portal: string;
  /** Date the email was sent, YYYY-MM-DD in India time. */
  date: string;
  /** Sender's domain only, never the full address. */
  senderDomain: string;
  /** Shortened subject line, shown to the user while they review the import. */
  subject: string;
  /**
   * True when the email came from a hiring system or a no-reply address, false when a
   * person seems to have written it. Missing on imports saved before this was added.
   */
  automated?: boolean;
  /** The sender's display name when a person wrote the email. Kept private. */
  person?: string;
  /** True for an application the user sent themselves, such as an email with their CV. */
  outgoing?: boolean;
  /** Recruitment agency that sent the email for a client, when it says so. */
  agency?: string;
}

export interface EmailInput {
  from: string;
  subject: string;
  date: string;
  text: string;
  /** First recipient, "Name <address>". Used for applications the user sent. */
  to?: string;
  /** True when a CV, resume or cover letter seems to be attached. */
  hasCv?: boolean;
}

export interface Confirmation {
  provider: string;
  code: string;
  link: string;
}

/** Subject phrases for providers whose rules match on subject text (Outlook, iCloud). */
export const SUBJECT_PHRASES = [
  "your application",
  "thank you for applying",
  "thanks for applying",
  "application received",
  "application submitted",
  "application sent",
  "application was sent",
  "successfully applied",
  "you applied",
  "you have applied",
  "indeed application",
  "thank you for your interest",
  "application status",
  "application update",
  "your candidature",
  "your candidacy",
  "your profile for",
  "interview",
  "shortlisted",
  "next round",
  "assessment",
  "offer letter",
  "offer of appointment",
  "job opportunity",
];
const ATS_SENDERS = [
  // Global hiring systems
  "myworkday.com",
  "myworkdayjobs.com",
  "greenhouse.io",
  "greenhouse-mail.io",
  "lever.co",
  "hire.lever.co",
  "successfactors.com",
  "taleo.net",
  "oraclecloud.com",
  "icims.com",
  "smartrecruiters.com",
  "ashbyhq.com",
  "workable.com",
  "jobvite.com",
  "recruitee.com",
  "bamboohr.com",
  "breezy.hr",
  "teamtailor.com",
  "eightfold.ai",
  "avature.net",
  "applytojob.com",
  // Indian hiring systems
  "darwinbox.in",
  "keka.com",
  "zohorecruit.com",
  "zohorecruit.in",
  "freshteam.com",
  "peoplestrong.com",
  "turbohire.co",
  "zwayam.com",
  // Tests
  "hackerrank.com",
  "codility.com",
  "mettl.com",
  "hackerearth.com",
  "testgorilla.com",
  "imocha.io",
  // Job sites' own application emails (not their alerts)
  "jobs-noreply@linkedin.com",
];
/**
 * Gmail search used to create the forwarding filter: emails from hiring systems, or with
 * application wording in the subject. Job boards' alert emails are excluded.
 */
export const GMAIL_FILTER =
  `{from:(${ATS_SENDERS.join(" OR ")}) subject:(${SUBJECT_PHRASES.map((p) => `"${p}"`).join(" OR ")})}` +
  ' -"job alert" -"jobs for you" -"recommended jobs" -"jobs matching" -"is hiring"';

export const KIND_LABEL: Record<ImportKind, string> = {
  applied: "Application received",
  review: "Application under review",
  outreach: "Recruiter reached out",
  assessment: "Assessment or assignment",
  interview: "Interview invitation",
  rescheduled: "Interview rescheduled",
  hold: "On hold",
  offer: "Offer",
  rejected: "Rejection",
  withdrawn: "Withdrawn",
};

const PORTALS: [RegExp, string][] = [
  [/(^|\.)myworkday(jobs)?\.com$|(^|\.)workday\.com$/, "Workday"],
  [/(^|\.)greenhouse(-mail)?\.io$/, "Greenhouse"],
  [/(^|\.)lever\.co$/, "Lever"],
  [/(^|\.)successfactors\.(com|eu)$|(^|\.)sap\.com$/, "SuccessFactors"],
  [/(^|\.)taleo\.net$/, "Taleo"],
  [/(^|\.)icims\.(com|eu)$/, "iCIMS"],
  [/(^|\.)smartrecruiters\.com$/, "SmartRecruiters"],
  [/(^|\.)ashbyhq\.com$/, "Ashby"],
  [/(^|\.)darwinbox\.(in|io|com)$/, "Darwinbox"],
  [/(^|\.)keka\.com$/, "Keka"],
  [/(^|\.)zohorecruit\.(com|in)$/, "Zoho Recruit"],
  [/(^|\.)freshteam\.com$/, "Freshteam"],
  [/(^|\.)naukri\.com$/, "Naukri"],
  [/(^|\.)linkedin\.com$/, "LinkedIn"],
  [/(^|\.)indeed\.com$/, "Indeed"],
  [/(^|\.)iimjobs\.com$/, "iimjobs"],
  [/(^|\.)hirist\.(com|tech)$/, "Hirist"],
  [/(^|\.)foundit\.in$|(^|\.)monsterindia\.com$/, "Foundit"],
  [/(^|\.)instahyre\.com$/, "Instahyre"],
  [/(^|\.)cutshort\.io$/, "Cutshort"],
  [/(^|\.)wellfound\.com$/, "Wellfound"],
  [/(^|\.)glassdoor\.(com|co\.in)$/, "Glassdoor"],
  [/(^|\.)oraclecloud\.com$/, "Oracle Recruiting"],
  [/(^|\.)workable(mail)?\.com$/, "Workable"],
  [/(^|\.)jobvite\.com$/, "Jobvite"],
  [/(^|\.)recruitee\.com$/, "Recruitee"],
  [/(^|\.)bamboohr\.com$/, "BambooHR"],
  [/(^|\.)breezy\.hr$/, "Breezy"],
  [/(^|\.)teamtailor(-mail)?\.com$/, "Teamtailor"],
  [/(^|\.)eightfold\.ai$/, "Eightfold"],
  [/(^|\.)avature\.net$/, "Avature"],
  [/(^|\.)applytojob\.com$/, "JazzHR"],
  [/(^|\.)peoplestrong\.com$/, "PeopleStrong"],
  [/(^|\.)turbohire\.co$/, "TurboHire"],
  [/(^|\.)zwayam\.com$/, "Zwayam"],
  [/(^|\.)kekamail\.com$/, "Keka"],
  [/(^|\.)brassring\.com$/, "BrassRing"],
  [/(^|\.)klimb\.io$/, "Klimb"],
  [/(^|\.)param\.ai$/, "Param"],
  [/(^|\.)kula\.ai$/, "Kula"],
  [/(^|\.)cloud\.oracle\.com$/, "Oracle Recruiting"],
  [/(^|\.)shine\.com$/, "Shine"],
  [/(^|\.)apna\.co$/, "apna"],
  [/(^|\.)internshala\.com$/, "Internshala"],
  [/(^|\.)hackerrank\.com$/, "HackerRank"],
  [/(^|\.)codility\.com$/, "Codility"],
  [/(^|\.)mettl\.com$/, "Mercer Mettl"],
  [/(^|\.)hackerearth\.com$/, "HackerEarth"],
  [/(^|\.)testgorilla\.com$/, "TestGorilla"],
  [/(^|\.)imocha\.io$/, "iMocha"],
];
const FREE_MAIL =
  /^(gmail|googlemail|outlook|hotmail|live|yahoo|ymail|rediffmail|icloud|me|proton|protonmail|zoho|zohomail|aol)\./;

const words = (list: string[]) => new RegExp(`\\b(${list.join("|")})\\b`, "i");

// Order matters: the first kind with a clear match wins. A rejection that also says
// "thank you for applying" is a rejection; a reschedule that says "unfortunately" is a
// reschedule. Words in WEAK only count when nothing clearer matched.
const PATTERNS: [ImportKind, RegExp][] = [
  [
    "withdrawn",
    words([
      "(withdrawn|withdrew|have withdrawn) your (application|candidature|candidacy)",
      "your (application|candidature|candidacy) (has been|was) withdrawn",
      "(confirm|confirming|processed) (the |your )?withdrawal",
      "withdrawal of your (application|candidature|candidacy)",
    ]),
  ],
  [
    "rescheduled",
    words([
      "reschedul(e|ed|ing)",
      "postpone(d|ment)?",
      "(new|revised|updated|changed) (time|slot|date|timing) for (your|the) (interview|call|discussion|round)",
      "interview (time|slot|date) (has )?(changed|moved)",
    ]),
  ],
  [
    "rejected",
    words([
      "unfortunately",
      "regret to (inform|let you know|share|advise)",
      "we regret that",
      "(are|am) (sorry|afraid) to (inform|let you know|share)",
      "not (be )?(moving|move|progressing|proceeding|going) (forward|further|ahead)",
      "(will not|won't|cannot|can't|unable to) (be )?(proceed|proceeding|progress|progressing|move|moving|take|taking) (forward |ahead )?(with )?(you|your (application|candidature|candidacy|profile))",
      "decided (not to|to (move|proceed|go|progress) (forward|ahead|on) with (an)?other)",
      "(moved?|moving|proceed(ed|ing)?|go(ne|ing)?|went|progress(ed|ing)?) (forward|ahead|on) with (an)?other (candidate|applicant|profile|individual)s?",
      "(pursue|pursuing|selected|chosen|chose|select|hire|hired|identified) (an)?other (candidate|applicant|profile|individual)s?",
      "other candidates",
      "(closer|better|stronger) (match|fit|aligned)",
      "(not|isn't|is not|wasn't|was not) (a |the )?(right |good |strong |suitable |close )?(fit|match)",
      "profile (does not|doesn't|did not|didn't) (match|meet|align|fit)",
      "not (been )?(selected|shortlisted|chosen|successful|considered)",
      "(been |were |was )?unsuccessful",
      "no longer (under consideration|being considered|considering)",
      "not (be )?(taking|considering) (you|your (application|candidature|candidacy|profile))",
      "(does|do|did) not (currently )?(match|meet|align with|fit) (the|our|this|what) [^.!?]{0,40}(role|position|requirements?|needs?)",
      "not be considered further",
      "position has (now )?been (filled|closed|cancelled)",
      "(role|position|requisition|opening|vacancy) (has been|is now|was) (filled|closed|cancelled)",
      "(keep|retain) your (resume|cv|profile|details) (on file|in our (database|system|records))",
      "offer (has been |is |was )?(rescinded|revoked|retracted|withdrawn)",
      "(rescind|revoke|retract|withdraw)(ing)? (the|our|your) offer",
    ]),
  ],
  [
    "offer",
    words([
      "offer letter",
      "pleased to offer you (the|a|this) (position|role|job)",
      "(extend|extending) (you )?an offer( of employment)?",
      "offer of (employment|appointment)",
      "appointment letter",
      "job offer",
      "letter of intent",
      "compensation letter",
      "(you have|you've) been selected for the (role|position|post)",
      "welcome (aboard|to the team)",
      "(date of joining|joining date|onboarding)",
    ]),
  ],
  [
    "hold",
    words([
      "(role|position|requisition|opening|hiring|process|vacancy) (is |has been |was )?(currently |now |temporarily )?(put |placed |kept )?on hold",
      "on hold (for now|for the time being|until)",
      "(hiring|recruitment) (freeze|pause|is paused|has been paused)",
      "(temporarily )?paused (the )?(hiring|recruitment|process)",
    ]),
  ],
  [
    "interview",
    words([
      "interview (invitation|invite|scheduled|confirmation|details|slot|request|with|link|call)",
      "(schedule|set up|arrange|book) (an|your|the|a) (interview|call|discussion|conversation)",
      "(invite|inviting) you (to|for) (an |a |the )?(next round|interview|discussion|conversation|call|chat)",
      "would like to (invite you|speak with you|talk to you|connect with you|discuss)",
      "(share|confirm|let us know) your availability",
      "(telephonic|phone|video|virtual|technical|hr|managerial|manager|f2f|face[- ]to[- ]face|first|second|third|final|panel|culture|director|leadership|ceo) (interview|round|screening|discussion)",
      "shortlisted (for|to)",
      "been shortlisted",
      "next round",
      "move (you )?(forward|ahead) to the next",
      "(you have|you've) been selected for (the )?(next|second|final|technical|hr|interview)",
    ]),
  ],
  [
    "assessment",
    words([
      "online (assessment|test)",
      "coding (test|challenge|assessment|round)",
      "take[- ]home",
      "assignment",
      "hackerrank|codility|mettl|hackerearth|testgorilla|imocha|hirepro|amcat|shl|pymetrics",
      "aptitude test",
      "psychometric",
      "case study",
      "(take|complete|attempt) (a|an|our|your) ([a-z-]+ )?(test|assessment)",
      "(complete|take|attempt) the (test|assessment|assignment|challenge)",
    ]),
  ],
  [
    "outreach",
    words([
      "came across your (profile|resume|cv)",
      "(found|saw|noticed|viewed) your (profile|resume|cv)",
      "on behalf of (our|my|a) client",
      "(are you|would you be) (open|interested) (to|in) (exploring|a change|new opportunities|this (role|position|opportunity))",
      "(exciting|great|suitable|relevant) (job )?(opportunity|opening) (with|at|for)",
      "(share|send) (me |us )?your (updated )?(cv|resume|profile)",
      "(current|expected) ctc",
      "notice period",
    ]),
  ],
  [
    "review",
    words([
      "(application|profile|candidature) is (currently )?(under|in) (review|process|consideration)",
      "(currently |still )?(reviewing|evaluating|assessing) your (application|profile|candidature)",
      "being (reviewed|considered|evaluated)",
      "(take|taking|move|moving) your (application|candidature|profile) (forward|ahead|further)",
      "application (status|update): (in review|under review|in process)",
    ]),
  ],
  [
    "applied",
    words([
      "thank(s| you) for (applying|your application|your interest)",
      "your application (has )?(just )?(landed|arrived|made it)",
      "application (has been |was )?(received|submitted|sent)",
      "we (have )?received your (job )?application",
      "successfully applied",
      "applied successfully",
      "your (recent )?(job )?application (for|to)",
      "application confirmation",
      "application was sent",
      "indeed application",
      "you (have )?applied (to|for)",
      "items were sent to",
      "we('ve| have) received your (resume|cv|profile)",
      "thank you for (submitting|sharing) your (application|resume|cv|profile)",
      "received your candidature",
    ]),
  ],
];

// Words that also appear in ordinary mail ("Unfortunately your order is late"). When one
// of these is the only match, the email also needs job wording, unless it comes from a
// hiring system. This keeps orders, newsletters and promotions out, even if someone
// forwards all of their mail by mistake.
const WEAK =
  /^(unfortunately|regret to .*|(are|am) (sorry|afraid) to .*|other candidates|assignment|case study|take[- ]home|shl|amcat|(been |were |was )?unsuccessful|next round|not (been )?considered|would like to (speak with you|talk to you|connect with you|discuss)|(share|confirm|let us know) your availability|(schedule|set up|arrange|book) (an|your|the|a) (call|discussion|conversation)|(invite|inviting) you (to|for) (an |a |the )?(discussion|conversation|call|chat)|(keep|retain) your .*|(closer|better|stronger) (match|fit|aligned)|(not|isn't|is not|wasn't|was not) .*(fit|match)|reschedul(e|ed|ing)|postpone(d|ment)?|being (reviewed|considered|evaluated)|welcome (aboard|to the team)|(date of joining|joining date|onboarding)|notice period|(current|expected) ctc|(exciting|great|suitable|relevant) .*|(found|saw|noticed|viewed) your .*|job offer|(temporarily )?paused .*|on hold .*)$/i;
const JOB_CONTEXT =
  /\b(your application|applied|applying|candidate|candidacy|candidature|position|role|opening|vacancy|requisition|recruit(ment|er|ing)?|hiring (team|manager|process)|talent acquisition|resume|cv|job|interview|hr round|offer letter)\b/i;
// Job alerts and newsletters mention applying but are not about the user's own application.
const NOISE =
  /\b(newsletter|view (this email )?in (your )?browser|order (has been )?(shipped|delivered|confirmed)|your order|invoice|otp|one[- ]time password|webinar|% off|sale ends|job alert|jobs? (you may|you might|matching|recommended)|recommended jobs|new jobs for you|similar jobs|people also applied|unsubscribe from job alerts|is hiring\b|apply now\b|top jobs)\b/i;

// Confirmations often explain what happens next: "if you are not selected, keep an eye on
// our jobs page", "we will contact you if you are shortlisted". Nothing has been decided
// yet, so these clauses must not count as a rejection or an invitation.
const OUTCOME =
  "(selected|shortlisted|chosen|successful|unsuccessful|considered|qualif(y|ied|ications)|match(es)?|fit|suitable|progress(ed)?|move(d)? (forward|ahead)|next (step|stage|round)s?)";
const CONDITIONAL = new RegExp(
  `\\b(if|should (you|your|we)|in case|unless|whether|in the event)\\b[^.!?\\n]*\\b${OUTCOME}\\b[^.!?\\n]*|\\bonly\\b[^.!?\\n]*\\b(selected|shortlisted|successful)\\b[^.!?\\n]*`,
  "gi",
);

/** One line per paragraph, plain quotes, and no "if you are selected" clauses. */
function settled(head: string): string {
  return head
    .replace(/[\u2018\u2019]/g, "'")
    .split(/\r?\n\s*\n/)
    .map((paragraph) => paragraph.replace(/\s*\n\s*/g, " "))
    .join("\n")
    .replace(CONDITIONAL, " ");
}

const THANKS =
  /\b(thank(s| you) for (applying|your (application|interest))|(received|got) your application)\b/i;
const INVITES =
  /\b(availab(le|ility)|calendly|meet\.google|zoom\.us|teams\.microsoft|webex|google meet|time ?slots?|(schedule|book|confirm) (a|an|your)|scheduled|inviting|invite you|invitation|you have been (shortlisted|selected)|you've been (shortlisted|selected)|are shortlisted|\d{1,2}([:.]\d{2})? ?(am|pm))\b/i;

// Reminders about an application that was never sent, and surveys about the process.
const NOT_SENT =
  /\b((complete|finish|submit) your application (for|to|by|before|now|today)|application [^.!?\n]{0,80}(still |is )incomplete|started an application|has ?n[o']t been submitted|(draft application|application [^.!?\n]{0,120}(draft mode|saved as a draft|pending submission))|feedback (on|about) your application( process)?)\b/i;
// A bank's "your application" can be for a card or a loan.
const BANK_PRODUCT =
  /\b((credit card|loan) application|application for (an?|your|the) [^.!?\n]{0,40}(credit card|loan)|video kyc)\b/i;
const JOB_WORDS =
  /\b(role|position|job id|vacancy|candidate|candidature|recruit(ment|er|ing)?|hiring|interview)\b/i;

const clean = (value: string, max: number) =>
  value
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** Splits "Name <user@domain>" into display name and lower-case address. */
export function parseAddress(raw: string): { name: string; address: string } {
  const match = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(raw);
  if (match) return { name: clean(match[1], 120), address: match[2].trim().toLowerCase() };
  return { name: "", address: raw.trim().toLowerCase() };
}
const domainOf = (address: string) => address.split("@")[1]?.replace(/[>\s]/g, "") || "";

export function portalFor(domain: string): string {
  for (const [pattern, name] of PORTALS) if (pattern.test(domain)) return name;
  return "";
}

/** Date in India time, YYYY-MM-DD. Falls back to today for an unreadable date. */
export function indiaDate(raw: string, now = new Date()): string {
  const parsed = Date.parse(raw);
  const time = Number.isNaN(parsed) ? now.getTime() : parsed;
  return new Date(time + 330 * 60000).toISOString().slice(0, 10);
}

/**
 * A forwarded-by-hand email ("Fwd:") carries the original sender, date and subject
 * in its body. Automatic forwarding keeps the original headers, so this is only
 * used when the subject says the message was forwarded.
 */
export function unwrapForward(input: EmailInput): EmailInput {
  if (!/^\s*(fwd?|fw)\s*:/i.test(input.subject)) return input;
  const marker =
    /(-{3,}\s*Forwarded message\s*-{3,}|-{3,}\s*Original Message\s*-{3,}|^From:\s.+$)/im.exec(
      input.text,
    );
  if (!marker) return { ...input, subject: input.subject.replace(/^\s*(fwd?|fw)\s*:\s*/i, "") };
  const rest = input.text.slice(marker.index);
  const header = (name: string) =>
    new RegExp(`^\\s*\\*?${name}:\\*?\\s*(.+)$`, "im").exec(rest.slice(0, 1500))?.[1]?.trim() || "";
  const from = header("From");
  const date = header("Date") || header("Sent");
  const subject = header("Subject");
  const to = header("To");
  return {
    ...input,
    to: to || input.to,
    from: from || input.from,
    date: date || input.date,
    subject: subject || input.subject.replace(/^\s*(fwd?|fw)\s*:\s*/i, ""),
    text: rest,
  };
}

const LEGAL =
  /\b(private limited|pvt\.?|pvt\.? ltd\.?|limited|ltd\.?|llp|inc\.?|llc|corp(oration)?\.?|plc|gmbh|co\.)$/i;
const GENERIC_NAME =
  /\b(careers?|recruit(ing|ment|er|ers)?|talent( acquisition)?|hiring|hr|human resources|people( services| hub)?|jobs?|team|no[- ]?reply|do[-_ ]?not[-_ ]?reply|notifications?|workday|via|at|the)\b/gi;
/** A hiring department after the company's name: "Example Motors P&O". */
const DEPARTMENT = /(?<=\w)\s+(p\s?&\s?[oc]|people (&|and) (organi[sz]ation|culture))$/i;

// ---- Guardrails: words that can never be a company or a job title ----

/** A template field the sender forgot to fill in: "#jobtitle", "{{company}}", "[Job Title]". */
const TEMPLATE_FIELD =
  /^#|[{}]|<\/?\w+>|\$\w|%\w+%|^\[.*\]$|\b(job|company|position|role|candidate|first|last)[_-]?(title|name)\b/i;
/** Mailbox names, hiring teams and hiring systems' own domains. */
const NOT_A_COMPANY = new RegExp(
  "^(the )?(" +
    [
      "unknown( company)?|company|employer|client|confidential|test",
      "(workday[ .-]*)?(do[ ._-]*not|don'?t|no)[ ._-]*reply( .*)?",
      "(auto|automated|automatic|system)[ ._-]*(reply|message|e?mail|notification|generated)?s?",
      "notifications?|alerts?|mailer([ -]?daemon)?|postmaster|info|support|admin|hello|sender",
      "(global |corporate )?(hr|human resources|people|talent|careers?|jobs?|recruit(ing|ment|er|ers)|hiring|ta)( (acquisition|team|hub|services|department|operations|ops|portal|group))*",
      "global|india|team|candidates?|applicants?|(job )?applications?|dear .*|hi .*",
      "oracle ?cloud|my ?workday( ?jobs)?|greenhouse-?mail|workable ?mail|keka ?mail|success ?factors|indeed ?apply",
      "(g|e|hot|proton|yahoo )?mail|outlook|agentmail|sendgrid|mailgun|amazonses",
    ].join("|") +
    ")$",
  "i",
);
/** Words from a sentence, in lower case. They mean the reader cut out text, not a name. */
const SENTENCE =
  /(^|\s)(you|your|you're|you've|we|we're|we've|our|us|this|that|these|please|thanks?|i|my|will|would|has|have|been|are|was|were)(\s|$)/;
/** "position at Gurgaon, India" names the office, not the employer. */
const PLACES =
  /^((new |navi |greater )?(india|delhi|delhi ncr|ncr|mumbai|bombay|bengaluru|bangalore|gurgaon|gurugram|noida|hyderabad|chennai|pune|kolkata|ahmedabad|jaipur|indore|kochi|chandigarh|dubai|abu dhabi|uae|singapore|london|uk|usa?|remote|apac|emea)[\s,/-]*)+$/i;
const LINK = /https?:|www\.|@|\S\.\w{2,}\//i;

/** True for a "company" that is really a template field, a mailbox or a hiring system. */
export function isJunkCompany(value: string): boolean {
  const name = value.trim();
  return (
    !/\p{L}/u.test(name) ||
    TEMPLATE_FIELD.test(name) ||
    NOT_A_COMPANY.test(name) ||
    PLACES.test(name) ||
    LINK.test(name) ||
    SENTENCE.test(name) ||
    name.split(/\s+/).length > 9
  );
}

/** True for a "job title" that is really a template field or a piece of a sentence. */
export function isJunkRole(value: string): boolean {
  const role = value.trim();
  return (
    !/\p{L}{2}/u.test(role) ||
    TEMPLATE_FIELD.test(role) ||
    NOT_A_ROLE.test(role) ||
    LINK.test(role) ||
    SENTENCE.test(role) ||
    role.split(/\s+/).length > 16
  );
}

/**
 * Empties names that can't be right, so the user is asked for them instead. Used on every
 * new import, and on imports that were already waiting when a rule was added.
 */
export function checkedDraft(draft: ImportDraft): ImportDraft {
  return {
    ...draft,
    company: draft.company && isJunkCompany(draft.company) ? "" : draft.company,
    role: draft.role && isJunkRole(draft.role) ? "" : draft.role,
  };
}

function tidyCompany(value: string): string {
  let name = clean(value.replace(/[®™\ufeff\u200b-\u200d]/g, ""), 120)
    .replace(/\(\s*\)?/g, " ")
    .trim()
    .replace(/^[A-Z]{1,2}\.\s+/, "")
    .replace(/^[\s"'“‘(.,:;-]+|[\s"'”’).,!:;-]+$/g, "")
    .replace(/\s+team$/i, "")
    .replace(DEPARTMENT, "")
    // "HSBC Group" is HSBC, but "Boston Consulting Group" keeps its full name.
    .replace(/^(\S+)\s+group$/i, "$1");
  // "Example Pvt. Ltd." loses both words.
  name = name.replace(LEGAL, "").trim().replace(LEGAL, "").trim();
  return name.length >= 2 && name.length <= 80 ? name : "";
}

/** Normalised key for matching an import to an existing application. */
export function companyKey(value: string): string {
  return value
    .toLowerCase()
    .replace(LEGAL, "")
    .replace(/[^a-z0-9]+/g, "");
}

/** Words in a job title. A "company" with one of these is a role the template put there. */
const ROLE_WORD =
  /\b(manager|analyst|associate|engineer|scientist|consultant|executive|specialist|developer|designer|director|lead|intern|trainee|officer|coordinator|strategist|recruiter|accountant|administrator|architect|head of|chief of staff)\b/i;
const NAME = "([A-Z][\\w&.' -]{1,60}?)";
// A full stop ends a name only before a space: "Fairdeal.Market" is one name.
const nameEnd = (extra = "") =>
  `(?=[,!:;(\\n]|\\.(?:\\s|$)|\\s+(?:${extra}has|is|was|and(?=\\s+[a-z])|we|We|You|Your|-)(?:\\s|$)|$)`;
const COMPANY_PATTERNS: RegExp[] = [
  // Some systems put it first: "[Example Ltd.] Your application received".
  /^\[([A-Z][^\]\n]{1,60})\]/,
  // Naukri and others: "applied to Senior Analyst at HSBC".
  new RegExp(
    `\\b(?:applied (?:to|for)|(?:[Aa]pplication|applying) for)\\s+[^\\n]{2,110}?\\s+at\\s+${NAME}${nameEnd()}`,
  ),
  new RegExp(
    `\\b(?:applying|[Aa]pplication|applied|interest)\\s+(?:to|at|with)\\s+${NAME}${nameEnd("for|")}`,
  ),
  new RegExp(
    `\\b(?:position|role|opening|opportunity|opportunities)\\s+(?:at|with)\\s+${NAME}${nameEnd()}`,
  ),
  // LinkedIn: "Your application was sent to HSBC". Indeed: "items were sent to HSBC".
  new RegExp(`\\b(?:application was|were) sent to\\s+${NAME}${nameEnd("for|")}`),
  new RegExp(
    `\\b(?:careers? (?:at|with)|landed at|(?:working|work|career) with us at|[Gg]reetings from)\\s+${NAME}${nameEnd()}`,
  ),
  new RegExp(`\\bjoin(?:ing)?\\s+${NAME}${nameEnd("as|")}`),
  new RegExp(`\\b[Ii]nterest in\\s+${NAME}(?=[.!])`),
];

/** Hirist: "Application Successful: Example Ltd - Product Manager (4-9 yrs)". */
function hiristJob(subject: string): { company: string; role: string } | null {
  const title = /^application successful\s*:\s*(.+?)\s*(\([^)]*yrs?\))?\s*$/i.exec(subject)?.[1];
  if (!title) return null;
  const cut = title.indexOf(" - ");
  const first = cut > 0 ? title.slice(0, cut) : "";
  // Without a company, the title starts with the role itself.
  if (!first || ROLE_WORD.test(first)) return { company: "", role: tidyRole(title) };
  return { company: tidyCompany(first), role: tidyRole(title.slice(cut + 3)) };
}

const PORTAL_KEYS = new Set(PORTALS.map(([, name]) => companyKey(name)));
const plain = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** The name in an address or domain, without the mailbox part: "ncrexample", "examplebank". */
function addressName(address: string): string {
  const [mailbox, domain = ""] = address.split("@");
  if (portalFor(domain)) {
    // Workday and similar systems often send from <company>@myworkday.com.
    const local = mailbox.split("+")[0];
    return MACHINE_LOCAL.test(local) ||
      /no-?reply|notification|alerts?|jobs?|mail|apply|info|sender|enterprise/i.test(local)
      ? ""
      : local;
  }
  return !domain || FREE_MAIL.test(domain) ? "" : rootOf(domain);
}

/** "mail.example.co.in" → "example". */
function rootOf(domain: string): string {
  const parts = domain.split(".");
  return (
    (parts.length > 2 && /^(co|com|net|org)$/.test(parts.at(-2)!) ? parts.at(-3) : parts.at(-2)) ||
    ""
  );
}

/** How the email itself writes an address's name: "examplebank" → "Example Bank". */
function spelledOut(name: string, source: string): string {
  const key = plain(name);
  if (key.length < 2) return "";
  for (const line of source.replace(/\S*(?:@|:\/\/|www\.)\S*/g, " ").split("\n")) {
    const tokens = line.match(/[\p{L}\p{N}&.'-]+/gu) || [];
    for (let i = 0; i < tokens.length; i++) {
      if (!/^[\p{Lu}\p{N}]/u.test(tokens[i])) continue;
      let joined = "";
      for (let j = i; j < tokens.length && joined.length < key.length; j++) {
        joined += plain(tokens[j]);
        if (joined === key) return tokens.slice(i, j + 1).join(" ");
      }
    }
  }
  return "";
}

const TEAM =
  "(?:[Tt]alent(?: [Aa]cquisition)?|[Rr]ecruit(?:ing|ment)|[Hh]iring|[Cc]areers?|HR|[Hh]uman [Rr]esources|[Pp]eople)";
/** The company named in the sign-off or the copyright line, when the sender names none. */
function signedBy(text: string): string[] {
  const names: string[] = [];
  const closing =
    /(?:^|[\n.!] ?)(?:(?:best|kind|warm|many)? ?(?:regards|wishes|thanks)(?: from)?|(?:yours )?sincerely|cheers)\s*,?\s*(?=[\n A-Z])/gi;
  const end = [...text.matchAll(closing)].at(-1);
  if (end) {
    const tail = text.slice(end.index + end[0].length, end.index + end[0].length + 400);
    const team = new RegExp(
      `^(?:[Tt]he )?([A-Z][\\w&.®' -]{1,50}?)\\s*\\|?\\s*${TEAM}(?: [Tt]eam)?\\b`,
    ).exec(tail);
    if (team) names.push(team[1]);
    // "Talent Acquisition Team" on one line, the company on the next. The name must appear
    // again, because the next line can also be a recruiter's own name.
    const next = new RegExp(`^(?:[Tt]he )?${TEAM}(?: [Tt]eam)?\\s*,?\\n\\s*([^\\n|]{2,60})`).exec(
      tail,
    );
    if (next && text.split(next[1].trim()).length > 2) names.push(next[1]);
  }
  const rights =
    /(?:©|\(c\)|copyrights?)\s*(?:\d{4}\s*[-–]\s*)?\d{4},?\s+([A-Z][\w&' -]{1,50}?)(?=[.,\n]|\s+All rights|$)/i.exec(
      text,
    );
  if (rights) names.push(rights[1]);
  return names;
}

/**
 * Looks for the company in the wording first, then the sender's name, the sender's
 * address and the sign-off. Every candidate passes the same guardrails; when none does,
 * the company stays empty and the user fills it in.
 */
function findCompany(
  subject: string,
  text: string,
  fromName: string,
  address: string,
  role = "",
): string {
  const [, domain = ""] = address.split("@");
  const own = addressName(address);
  const portal = portalFor(domain);
  const greeted = plain(
    /\b(?:hi|hello|dear|hey|hej)[ ,]+([\p{L}' ]{2,60}?)\s*[,!\n]/iu.exec(text)?.[1] || "",
  );
  const usable = (raw: string): string => {
    const name = tidyCompany(raw);
    return name &&
      !isJunkCompany(name) &&
      !/^(our|the|us|you|your|a|an)$/i.test(name) &&
      !ROLE_WORD.test(name) &&
      !/\d{5,}/.test(name) &&
      plain(name) !== greeted &&
      (!role || plain(name) !== plain(role))
      ? name
      : "";
  };
  // A hiring system's or job board's own name says nothing about the employer.
  const notPortal = (name: string) =>
    portal && PORTAL_KEYS.has(companyKey(name)) && plain(own) !== plain(name) ? "" : name;
  const body = text.slice(0, 3000);
  for (const source of [subject, body])
    for (const pattern of COMPANY_PATTERNS)
      for (const hit of source.matchAll(new RegExp(pattern.source, pattern.flags + "g"))) {
        const name = notPortal(usable(hit[1]));
        if (name) return name;
      }
  // A recruiter's own name is never the company.
  if (!senderType(`${fromName} <${address}>`).person) {
    const display = notPortal(
      usable(
        fromName
          .replace(DEPARTMENT, "")
          .replace(/\bTA\b|\s@\s*icims$/g, " ")
          .replace(GENERIC_NAME, " ")
          .replace(/[@|•·-]+/g, " "),
      ),
    );
    if (display) return display.replace(/^[a-z]/, (c) => c.toUpperCase());
  }
  const spelled = usable(spelledOut(own, subject + "\n" + text));
  if (spelled) return spelled;
  for (const candidate of signedBy(text)) {
    const name = notPortal(usable(candidate));
    if (name) return name;
  }
  // Only the address is left. On a hiring system a short one is an internal code.
  if (!own || (portal && plain(own).length < 5)) return "";
  return usable(own.replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()));
}

// Filler that a template puts where the role should be.
const NOT_A_ROLE =
  /^(us|you|your|our|it|this|that|position|role|job|job title|(following|above|same|below|applied)\b.*|other\b.*|#.*|time\b.*|of|the|open|listed\b.*|(the |a |an |any |your )?(new |recent )?(position|role|opening|opportunity|vacancy)s?|.*\b(interest|effort)\b.*)$/i;

function tidyRole(value: string): string {
  return clean(value.replace(/[\ufeff\u200b-\u200d]/g, ""), 120)
    .replace(/^[\s*"']+|[\s*"']+$/g, "")
    .replace(/^(a|an|the|our)\s+/i, "")
    .replace(/^(position|role|post)( of)?\s*:?\s+/i, "")
    .replace(/^[A-Z]{1,3}[-_]?\d{4,}\s+/, "")
    .replace(/([a-z])has been\b.*$/, "$1")
    .replace(
      /\s+(has been|was|is|and (we|are|is|for)|received|through (our|the)|via (our|the))\b.*$/i,
      "",
    )
    .replace(/[\s-]+[A-Z]{0,4}[-_]?\d{4,}\b.*$/, "")
    .replace(/\s+date of appl.*$/i, "")
    .replace(/\s+(position|role|opening)$/i, "")
    .replace(/\s+shortly$/i, "")
    .replace(/[\s|,–-]+$/, "")
    .slice(0, 100)
    .trim();
}

const ROLE = "([^\\n.;:!()]{2,110}?)";
// Where a role ends. " - " is part of many titles ("Associate - Growth"), so it is kept.
const roleEnd =
  "(?=\\s+(?:at|with|in(?! residence)|has|have|through|received|position|role|and we)\\b|\\s\\|\\s|,\\s+(?:and|we|our|reference|you|your|which|please|thank|it|with)\\b|\\.(?:\\s|$)|[\\n;:!()]|$)";
const ROLE_PATTERNS = [
  // Labels: "Job Title: Associate Job Id: 12", "the following job(s): Coordinator".
  /\bjob title\s*[:\n]\s*([^\n.,;:!()#]{2,100}?)(?=\s+job id\b|[\n.,;:!()]|$)/i,
  new RegExp(
    `\\bfollowing (?:job|position|role|opening)(?:\\(s\\)|s)?\\s*:\\s*${ROLE}${roleEnd}`,
    "i",
  ),
  new RegExp(`\\bposition applied\\s*:\\s*${ROLE}${roleEnd}`, "i"),
  /\bRe:\s*\d{5,}\s+([^\n.;:!()]{2,80}?)(?=[\n.;:!()]|$)/,
  new RegExp(
    `\\b(?:applied (?:to|for)|(?:applying|application) for)\\s+(?:the\\s+)?${ROLE}\\s+at\\s+[A-Z]`,
    "i",
  ),
  new RegExp(
    `\\b(?:for|to|in) (?:the|an?) (?:\\w+ )?(?:position|role|post) of\\s+${ROLE}${roleEnd}`,
    "i",
  ),
  /\b(?:for|to|in) the\s+([^\n.;:!()]{2,100}?)\s+(?:position|role|opening|post|job)\b/i,
  // "interest in Operations Analyst position", "interest in the position Services Associate".
  /\binterest in (?:the |our )?([^\n.;:!()]{2,100}?)\s+(?:position|role)\b/i,
  /\b(?:interest in|appl(?:ied|ying) (?:for|to)|application for) the (?:position|role)\s+([A-Z][^\n.;:!()]{2,100}?)(?=\s*[\n.;:!()]|$)/,
  /\b(?:position|role|post) of\s*:?\s*\n\s*([^\n;:!()]{2,110})/i,
  // Ashby: "Your application is currently in queue for Analyst I (A-1)".
  new RegExp(`\\bin (?:the |our )?queue for\\s+(?:the\\s+)?${ROLE}${roleEnd}`, "i"),
  new RegExp(
    `\\b(?:application|applying|applied)\\s+(?:received\\s+)?for\\s+(?:the\\s+)?${ROLE}${roleEnd}`,
    "i",
  ),
  // With a job number: "interest in Program Manager, Example (ID: 10)".
  /\binterest in\s+([^\n.;:!()]{2,100}?)\s+\((?:job )?(?:id|ref)?\W{0,2}\d+\)/i,
  new RegExp(`\\b(?:position|role|job)\\s*[:-]\\s*${ROLE}${roleEnd}`, "i"),
  // "Application Status for role R000001 Senior Analyst".
  /\bfor (?:the )?(?:role|position):?\s+([A-Z][^\n.;:!()]{2,100}?)(?=\s+at\s|[\n.;:!()]|$)/,
  // Workday: "R0000001 Product Manager - Thanks for your interest".
  /^[A-Z]{1,3}[-_]?\d{4,}\s+([^\n]{2,100}?)\s+[-–]\s+(?:thank|your|application|update)/i,
  /\bindeed application\s*:\s*([^\n,;!()]{2,80})/i,
];

// Wording that also fits a company ("applied to Example Labs"), so the text must have a
// job word in it.
const TITLED_PATTERNS = [
  new RegExp(`\\bapplied to\\s+(?:the\\s+)?${ROLE}${roleEnd}`, "gi"),
  /\bshortlisted for\s+(?:the\s+)?([^\n.;:!()]{2,100}?)(?=\s+(?:role|position)\b|[\n.;:!()]|$)/gi,
  /^interview (?:update|invitation|invite|scheduled|confirmation|details)\s*[:–-]+\s*([^\n]{2,100})$/gim,
];

/** "Strategic Analytics - Associate 210000001", when the subject gives only the number. */
function roleByNumber(subject: string, text: string): string {
  const id = /\b(?:job|requisition|req|reference|ref)\b[^\d\n]{0,12}(\d{5,})/i.exec(subject)?.[1];
  const before = id && text.slice(0, 4000).split(id)[0];
  if (!before || before.length === Math.min(text.length, 4000)) return "";
  return /(?:^|[.:\n|]\s*)([A-Z][^.:\n|]{2,90}?)[\s(–-]*$/.exec(before)?.[1] || "";
}

function findRole(subject: string, text: string): string {
  // "Sr. Associate" is one role, not the end of a sentence.
  const sources = [subject, text.slice(0, 3000)].map((s) => s.replace(/\b(Sr|Jr)\./g, "$1"));
  const usable = (raw: string): string => {
    const role = tidyRole(raw);
    return role.length >= 2 && !isJunkRole(role) ? role : "";
  };
  for (const pattern of ROLE_PATTERNS)
    for (const source of sources)
      for (const hit of source.matchAll(new RegExp(pattern.source, pattern.flags + "g"))) {
        const role = usable(hit[1]);
        if (role) return role;
      }
  for (const pattern of TITLED_PATTERNS)
    for (const source of sources)
      for (const hit of source.matchAll(pattern)) {
        const role = usable(hit[1]);
        if (role && ROLE_WORD.test(role)) return role;
      }
  const numbered = usable(roleByNumber(subject, text));
  return ROLE_WORD.test(numbered) ? numbered : "";
}

const MACHINE_LOCAL =
  /^(no-?reply|do-?not-?reply|donotreply|notifications?|alerts?|careers?|jobs?|talent|recruit(ing|ment|er|ers)?|hr|hiring|apply|applications?|info|mailer|system|workday|support|team|hello)([._+-].*)?$/i;
const MACHINE_NAME =
  /\b(no[- ]?reply|careers?|recruit(ing|ment)?|talent|hiring|human resources|hr|jobs?|team|people|notifications?|workday|portal|system|ta|applications?|india|global)\b/i;

/**
 * Was this written by a person or sent by a system? A person usually writes from their
 * own address with their own name, such as "Priya Sharma <priya.sharma@bank.com>".
 */
export function senderType(raw: string): { automated: boolean; person: string } {
  const { name, address } = parseAddress(raw);
  const [local = "", domain = ""] = address.split("@");
  const automated =
    Boolean(portalFor(domain)) ||
    MACHINE_LOCAL.test(local) ||
    !name ||
    MACHINE_NAME.test(name) ||
    // A display name that is just the company ("HSBC") is not a person.
    !/^[A-Za-z][A-Za-z.'-]+(\s+[A-Za-z][A-Za-z.'-]*){1,3}$/.test(name);
  return { automated, person: automated ? "" : clean(name, 80) };
}

// The user's own words when stepping back from a process.
const WITHDRAWING =
  /\b(withdraw(ing)? my (application|candidature|candidacy|name)|no longer (interested|wish to (be considered|proceed|continue))|(decline|declining|not accept(ing)?) (the|your|this) offer|accepted (another|an other|a different) (offer|position|role)|(not|no longer) (be )?(pursuing|proceeding with) (this|the) (role|opportunity|position))\b/i;

// Wording of an application the user wrote themselves.
const APPLYING =
  /\b(i am (writing|reaching out) to (apply|express my interest)|i(?:'d| would) like to apply|i (?:am|'m) (applying|interested in applying)|(?:like|wish|want) to apply for|please find (attached|enclosed) my (updated )?(resume|cv|cover letter|profile)|(?:attached|enclosed) (is|are) my (updated )?(resume|cv)|my (updated )?(resume|cv) (is )?(attached|enclosed)|application for the (?:post|position|role) of|application for)\b/i;

/**
 * An application the user sent: from their own address (or a personal address, with
 * application wording and a CV), to a recruiter or company. The recipient is the HR
 * contact; the company comes from the wording or the recipient's domain.
 */
function classifyOutgoing(input: EmailInput, self: string, now: Date): ImportDraft | null {
  const sender = parseAddress(input.from);
  const recipient = parseAddress(input.to || "");
  if (!recipient.address || recipient.address === sender.address) return null;
  const mine = Boolean(self) && sender.address === self.toLowerCase();
  const subject = clean(stripReplyPrefix(input.subject), 300);
  const head = subject + "\n" + latestMessage(input.text).slice(0, 6000);
  // The user withdrawing, or turning down an offer, in their own words.
  if (mine && WITHDRAWING.test(head)) {
    const domain = domainOf(recipient.address);
    return {
      kind: "withdrawn",
      company:
        findCompany(subject, input.text, "", "") ||
        (FREE_MAIL.test(domain) ? "" : findCompany("", "", "", "x@" + domain)),
      role: findRole(subject, input.text),
      portal: "",
      date: indiaDate(input.date, now),
      senderDomain: clean(domain, 120),
      subject: clean(subject, 200),
      automated: false,
      person: senderType(input.to || "").person,
      outgoing: true,
    };
  }
  const wording = APPLYING.test(head);
  const personal = FREE_MAIL.test(domainOf(sender.address));
  if (
    !(mine
      ? wording || (input.hasCv && JOB_CONTEXT.test(head))
      : personal && wording && input.hasCv)
  )
    return null;
  const domain = domainOf(recipient.address);
  const company =
    findCompany(subject, input.text, "", "") ||
    (FREE_MAIL.test(domain) ? "" : findCompany("", "", "", "x@" + domain));
  const name = senderType(input.to || "");
  return {
    kind: "applied",
    company,
    role: findRole(subject, input.text),
    portal: "",
    date: indiaDate(input.date, now),
    senderDomain: clean(domain, 120),
    subject: clean(subject, 200),
    automated: false,
    person: name.person,
    outgoing: true,
  };
}

// Wording that only automatic emails use, even when sent in a recruiter's name.
const AUTOMATED_TEXT =
  /\b(do not reply to this (e-?mail|message)|this (is an|e-?mail is an|e-?mail was|message was) (automated|automatically generated|auto-?generated|system generated)|automatically generated|auto-?generated (e-?mail|message)|this mailbox is not monitored|replies to this (e-?mail|message) (are|will) not)\b/i;

function sentBy(from: string, head: string) {
  const sender = senderType(from);
  return AUTOMATED_TEXT.test(head) ? { automated: true, person: "" } : sender;
}

/** "Re: Fwd: Interview" → "Interview". */
export function stripReplyPrefix(subject: string): string {
  return subject.replace(/^\s*((re|aw|sv|antw|fw|fwd)\s*(\[\d+\])?\s*:\s*)+/i, "");
}

/** The newest message of a reply: everything before "On … wrote:" or a quoted header. */
export function latestMessage(text: string): string {
  const cut =
    /^\s*On\s.{4,200}?wrote:\s*$|^\s*-{2,}\s*(Original Message|Forwarded message)\s*-{2,}|^\s*_{5,}\s*$|^\s*From:\s.+\n\s*(Sent|Date):/im.exec(
      text,
    );
  const top = (cut ? text.slice(0, cut.index) : text)
    .split("\n")
    .filter((line) => !/^\s*>/.test(line))
    .join("\n");
  // A very short reply ("Thanks!") keeps the quoted text, so the thread still reads.
  return top.trim().length >= 40 ? top : text;
}

/** The first kind with a clear match; weak words count only when nothing clearer did. */
function kindOf(head: string, trusted: boolean): ImportKind | null {
  const hitsOf = (pattern: RegExp) =>
    (head.match(new RegExp(pattern.source, "gi")) || []).map((hit) => hit.trim());
  for (const [name, pattern] of PATTERNS)
    if (hitsOf(pattern).some((hit) => !WEAK.test(hit))) return name;
  if (!trusted) return null;
  for (const [name, pattern] of PATTERNS) if (hitsOf(pattern).length) return name;
  return null;
}

const AGENCY_WORDS =
  /\b(on behalf of (our|my|a) client|(our|my) client|client of ours|(recruitment|staffing|placement|search|manpower|hr|talent|hiring) (firm|agency|consultancy|consultants|consulting|solutions|services|partners?)|executive search|headhunt(er|ing)|hiring partner (for|of))\b/i;

/** The agency's name, when the email says it is recruiting for a client. */
function agencyOf(head: string, fromName: string, domain: string): string {
  if (!AGENCY_WORDS.test(head)) return "";
  if (domain && !FREE_MAIL.test(domain) && !portalFor(domain)) {
    const root = rootOf(domain);
    if (root) return root.charAt(0).toUpperCase() + root.slice(1);
  }
  // A recruiter on a personal address: "Priya | ABC Consultants".
  const org = /[|@,-]\s*([A-Z][\w&. ]{2,60}?)\s*$/.exec(fromName)?.[1];
  return org ? clean(org, 80) : "Recruitment agency";
}

/** The client's name, when an agency names it: "our client, Sample Bank, is hiring". */
function clientOf(text: string): string {
  const hit =
    /\b(?:our|my) client,?\s+([A-Z][\w&.' -]{1,60}?)(?=,|\.|\s+(?:is|has|are|-|–|for|in|would|wants|will|needs|requires)\b)/.exec(
      text.slice(0, 4000),
    );
  const name = hit?.[1]?.trim() || "";
  return /^(a|an|the|one|leading|top|well|large|reputed|global|big)\b/i.test(name) ? "" : name;
}

/** "Senior Associate - Example Bank" → "Senior Associate", for a mail from Example Bank. */
function withoutCompany(role: string, company: string): string {
  const cut = Math.max(role.lastIndexOf(" - "), role.lastIndexOf(" – "));
  return cut > 0 && company && companyKey(role.slice(cut + 3)) === companyKey(company)
    ? role.slice(0, cut).trim()
    : role;
}

/** Reads one email and returns the facts, or null when it is not about the user's own application. */
export function classifyEmail(
  raw: EmailInput,
  now = new Date(),
  /** The user's own email address, to recognise applications they sent. */
  self = "",
): ImportDraft | null {
  // HTML emails arrive with long runs of spaces and blank lines, which are slow to search.
  const spaced = raw.text.replace(/[^\S\n]+/g, " ").replace(/\n(?: ?\n){2,}/g, "\n\n");
  const input = unwrapForward({ ...raw, text: spaced });
  const own = parseAddress(input.from).address;
  if ((self && own === self.toLowerCase()) || input.to) {
    const sent = classifyOutgoing(input, self, now);
    if (sent) return sent;
    // Anything else the user wrote themselves is not about their application.
    if (self && own === self.toLowerCase()) return null;
  }
  const subject = clean(stripReplyPrefix(input.subject), 300);
  // In a reply, only the newest message counts; quoted older messages are ignored.
  const text = latestMessage(input.text).slice(0, 20000);
  const head = subject + "\n" + text.slice(0, 6000);
  if (NOISE.test(subject) || (NOISE.test(head) && !/\byour application\b/i.test(head))) return null;
  const sender = parseAddress(input.from);
  const domain = domainOf(sender.address);
  const trusted = Boolean(portalFor(domain)) || JOB_CONTEXT.test(head);
  if (BANK_PRODUCT.test(head) && !JOB_WORDS.test(head)) return null;
  const read = settled(subject + "\n\n" + text.slice(0, 6000));
  let kind = kindOf(read, trusted);
  // An automatic "thank you for applying" that only mentions interviews is not an
  // invitation: a real one asks for a time or gives a date or a link.
  if (
    kind === "interview" &&
    THANKS.test(read) &&
    !INVITES.test(read) &&
    sentBy(input.from, head).automated
  )
    kind = "applied";
  if (!kind || (kind === "applied" && NOT_SENT.test(head))) return null;
  const board = hiristJob(subject);
  const agency = agencyOf(head, sender.name, domain);
  const client = agency ? clientOf(text) : "";
  const role = board?.role || findRole(subject, text);
  const company = agency
    ? client || `Client of ${agency}`
    : board
      ? board.company
      : findCompany(subject, text, sender.name, sender.address, role);
  return checkedDraft({
    kind,
    company,
    role: withoutCompany(role, company),
    portal: portalFor(domain),
    date: indiaDate(input.date, now),
    senderDomain: clean(domain, 120),
    subject: clean(subject, 200),
    ...sentBy(input.from, head),
    ...(agency ? { agency } : {}),
  });
}

const CONFIRM_LINK_HOSTS =
  /^https:\/\/(mail-settings\.google\.com|mail\.google\.com|isolated\.mail\.google\.com|account\.proton\.me|mail\.proton\.me|mail\.zoho\.(com|in|eu))\//i;

/**
 * Email providers send a confirmation to a new forwarding address. Loopback shows the
 * code or link to the user so they can finish setup. Links are only kept for known
 * provider hosts.
 */
export function forwardingConfirmation(input: EmailInput): Confirmation | null {
  const { address } = parseAddress(input.from);
  const domain = domainOf(address);
  const subject = input.subject;
  const confirming =
    /forward/i.test(subject + " " + input.text.slice(0, 2000)) &&
    /(confirm|verif|accept)/i.test(subject + " " + input.text.slice(0, 2000));
  if (!confirming) return null;
  let provider = "";
  if (/(^|\.)google\.com$/.test(domain)) provider = "Gmail";
  else if (/(^|\.)(proton\.me|protonmail\.com)$/.test(domain)) provider = "Proton Mail";
  else if (/(^|\.)zoho\.(com|in|eu)$/.test(domain)) provider = "Zoho Mail";
  else if (/(^|\.)(microsoft\.com|outlook\.com)$/.test(domain)) provider = "Outlook";
  else return null;
  const code =
    /\(#\s*(\d{6,12})\)/.exec(subject)?.[1] ||
    /\b(?:code|confirmation code|verification code)\D{0,20}(\d{4,12})\b/i.exec(input.text)?.[1] ||
    "";
  const link =
    (input.text.match(/https:\/\/[^\s<>"')\]]+/g) || []).find((url) =>
      CONFIRM_LINK_HOSTS.test(url),
    ) || "";
  if (!code && !link) return null;
  return { provider, code, link: link.slice(0, 600) };
}

// Kinds without a stage (under review, on hold) record the step and keep the stage.
const STAGE_FOR: Partial<Record<ImportKind, Stage>> = {
  applied: "Applied",
  outreach: "Screening",
  assessment: "Assignment",
  interview: "Interviewing",
  rescheduled: "Interviewing",
  offer: "Offer",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};
const RESULT_FOR: Partial<Record<ImportKind, string>> = {
  offer: "Offer",
  rejected: "Rejected",
  withdrawn: "Withdrew",
  hold: "On hold",
};
const FINAL: ImportKind[] = ["offer", "rejected", "withdrawn"];
const DAY = 86400000;
const days = (from: string, to: string) =>
  Math.round((Date.parse(to + "T12:00:00Z") - Date.parse(from + "T12:00:00Z")) / DAY);

const unknownRole = (value: string) => !value.trim() || value === "Role not stated";
const roleWords = (value: string) =>
  new Set(
    value
      .toLowerCase()
      .match(/[\p{L}\p{N}+#]{2,}/gu)
      ?.filter((w) => w !== "of") || [],
  );

/** False only when both roles are known and clearly different jobs at one company. */
function couldBeSameRole(a: string, b: string): boolean {
  if (unknownRole(a) || unknownRole(b)) return true;
  const [x, y] = [roleWords(a), roleWords(b)];
  const [small, large] = x.size <= y.size ? [x, y] : [y, x];
  return [...small].filter((word) => large.has(word)).length * 2 > small.size;
}

/** Picks the application an import most likely belongs to: same company, open first, newest first. */
export function matchProcess(records: Interview[], draft: ImportDraft): Interview | undefined {
  const key = companyKey(draft.company);
  if (!key) return undefined;
  const same = records.filter((record) => {
    const other = companyKey(record.company);
    return other && (other === key || other.startsWith(key) || key.startsWith(other));
  });
  const open = (record: Interview) =>
    !["Offer", "Rejected", "No reply", "Withdrawn"].includes(record.stage);
  const role = draft.role.trim().toLowerCase();
  if (draft.kind === "applied") {
    // A confirmation is a separate application unless it is the same role, or the same
    // day's confirmation for an application whose role is not known.
    return same.find((record) =>
      role
        ? record.role.trim().toLowerCase() === role
        : unknownRole(record.role) && record.appliedDate === draft.date,
    );
  }
  // A reply about one job must not close another job at the same company.
  return same
    .filter((record) => couldBeSameRole(record.role, draft.role))
    .sort(
      (a, b) =>
        Number(Boolean(role) && b.role.toLowerCase() === role) -
          Number(Boolean(role) && a.role.toLowerCase() === role) ||
        Number(open(b)) - Number(open(a)) ||
        (b.updatedAt || b.appliedDate || "").localeCompare(a.updatedAt || a.appliedDate || ""),
    )[0];
}

/** A new tracker entry built from an import. */
export function newProcessFromImport(draft: ImportDraft): Omit<Interview, "id"> {
  const base: Omit<Interview, "id"> = {
    company: draft.company || "Unknown company",
    role: draft.role || "Role not stated",
    stage: "Applied",
    coordinator: "",
    linkedinUrl: "",
    channel: draft.portal ? "Job portal" : "Email",
    agency: draft.agency || "",
    source: draft.portal,
    appliedDate: draft.kind === "applied" ? draft.date : "",
    lastContact: "",
    nextUpdate: "",
    notes: "",
    events: [],
  };
  return applyImport(base as Interview, draft) as Omit<Interview, "id">;
}

/** Applies an import to an existing application and records it on the private timeline. */
export function applyImport(process: Interview, draft: ImportDraft): Interview {
  const next: Interview = { ...process, events: [...(process.events || [])] };
  // A later email can name the job that the first one left out.
  if (draft.role && (unknownRole(next.role) || isJunkRole(next.role))) next.role = draft.role;
  if (!next.source && draft.portal) next.source = draft.portal;
  if (!next.coordinator && draft.person) next.coordinator = draft.person;
  if (!next.agency && draft.agency) next.agency = draft.agency;
  if (draft.kind === "applied") {
    if (!next.appliedDate || draft.date < next.appliedDate) next.appliedDate = draft.date;
  } else {
    if (!next.lastContact || draft.date >= next.lastContact) next.lastContact = draft.date;
    next.nextUpdate = "";
    // Never move a closed application backwards because an older email arrived late.
    const closed = ["Offer", "Rejected", "Withdrawn"].includes(next.stage);
    const stage = STAGE_FOR[draft.kind];
    // Recruiter outreach only starts a process; it never moves one back.
    const backwards = draft.kind === "outreach" && next.stage !== "Applied";
    if (!closed || FINAL.includes(draft.kind)) {
      if (stage && !backwards) next.stage = stage;
      if (RESULT_FOR[draft.kind]) next.result = RESULT_FOR[draft.kind];
    }
    if (draft.kind === "interview" || draft.kind === "rescheduled") next.interviewed = true;
    if (draft.kind === "offer") next.offered = true;
  }
  const since =
    next.appliedDate && draft.kind !== "applied" ? days(next.appliedDate, draft.date) : -1;
  const via = draft.portal || draft.senderDomain || "email";
  const detail =
    (draft.outgoing
      ? draft.kind === "withdrawn"
        ? `You withdrew by email (${draft.senderDomain || "email"}).`
        : `You applied by email (${draft.senderDomain || "email"}).`
      : `Imported from an email (${via}).`) +
    (since >= 0 ? ` ${since} day${since === 1 ? "" : "s"} after applying.` : "");
  if (next.events.length < 100)
    next.events.push({
      id: crypto.randomUUID(),
      date: draft.date,
      title: draft.outgoing
        ? draft.kind === "withdrawn"
          ? "You withdrew"
          : "You applied"
        : KIND_LABEL[draft.kind],
      detail,
      ...(draft.outgoing
        ? { from: "you" as const }
        : draft.automated === undefined
          ? {}
          : { from: draft.automated ? ("automated" as const) : ("person" as const) }),
    });
  return next;
}
