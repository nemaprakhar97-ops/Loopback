// Email import: turns one recruitment email into a small set of facts, and applies
// those facts to the private tracker. Pure functions, shared by the Worker and tests.
// The email body is only read here; nothing in this file stores it.
import type { Interview, Stage } from "./types";

export type ImportKind = "applied" | "assessment" | "interview" | "offer" | "rejected";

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
  "successfully applied",
  "application was sent",
  "indeed application",
  "you have applied",
  "you applied",
  "thank you for your interest",
  "update on your application",
  "regarding your application",
  "application status",
  "application update",
  "your candidature",
  "interview",
  "shortlisted",
  "offer letter",
  "assessment",
];
const ATS_SENDERS = [
  "myworkday.com",
  "myworkdayjobs.com",
  "greenhouse.io",
  "lever.co",
  "successfactors.com",
  "taleo.net",
  "icims.com",
  "smartrecruiters.com",
  "ashbyhq.com",
  "darwinbox.in",
  "keka.com",
  "zohorecruit.com",
  "freshteam.com",
];
/**
 * Gmail search used to create the forwarding filter: emails from hiring systems, or with
 * application wording in the subject. Job boards' alert emails are excluded.
 */
export const GMAIL_FILTER =
  `{from:(${ATS_SENDERS.join(" OR ")}) subject:(${SUBJECT_PHRASES.map((p) => `"${p}"`).join(" OR ")})}` +
  ' -"job alert" -"jobs for you" -"recommended jobs"';

export const KIND_LABEL: Record<ImportKind, string> = {
  applied: "Application received",
  assessment: "Assessment or assignment",
  interview: "Interview invitation",
  offer: "Offer",
  rejected: "Rejection",
};

const PORTALS: [RegExp, string][] = [
  [/(^|\.)myworkday(jobs)?\.com$|(^|\.)workday\.com$/, "Workday"],
  [/(^|\.)greenhouse(-mail)?\.io$/, "Greenhouse"],
  [/(^|\.)lever\.co$/, "Lever"],
  [/(^|\.)successfactors\.(com|eu)$|(^|\.)sap\.com$/, "SuccessFactors"],
  [/(^|\.)taleo\.net$/, "Taleo"],
  [/(^|\.)icims\.com$/, "iCIMS"],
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
];
const FREE_MAIL =
  /^(gmail|googlemail|outlook|hotmail|live|yahoo|ymail|rediffmail|icloud|me|proton|protonmail|zoho|zohomail|aol)\./;

// Order matters: a rejection that also says "thank you for applying" is a rejection.
const PATTERNS: [ImportKind, RegExp][] = [
  [
    "rejected",
    new RegExp(
      [
        "unfortunately",
        "regret to (inform|let you know|share|advise)",
        "we regret that",
        "(are|am) (sorry|afraid) to (inform|let you know|share)",
        "not (be )?(moving|move|progressing|proceeding|going) (forward|further|ahead)",
        "(will not|won't|cannot|can't|unable to) (be )?(proceed|proceeding|progress|progressing|move|moving|take|taking) (forward |ahead )?(with )?(you|your (application|candidature|candidacy|profile))",
        "decided (not to|to (move|proceed|go|progress) (forward|ahead|on) with (an)?other)",
        "(moved?|moving|proceed(ed|ing)?|go(ne|ing)?|went|progress(ed|ing)?) (forward|ahead|on) with (an)?other (candidate|applicant|profile|individual)s?",
        "(pursue|pursuing|selected|chosen|chose|select|hire|hired) (an)?other (candidate|applicant|profile|individual)s?",
        "other candidates",
        "(closer|better|stronger) (match|fit|aligned)",
        "(not|isn't|is not|wasn't|was not) (a |the )?(right |good |strong |suitable |close )?(fit|match)",
        "profile (does not|doesn't|did not|didn't) (match|meet|align|fit)",
        "not (been )?(selected|shortlisted|chosen|successful|considered)",
        "(been |were |was )?unsuccessful",
        "no longer (under consideration|being considered|considering)",
        "will not be (taking|considering) your application",
        "not be considered further",
        "position has (now )?been (filled|closed|cancelled)",
        "(role|position|requisition|opening) (has been|is now|was) (filled|closed|cancelled)",
        "(keep|retain) your (resume|cv|profile|details) (on file|in our (database|system|records))",
      ]
        .join("|")
        .replace(/^/, "\\b(")
        .replace(/$/, ")\\b"),
      "i",
    ),
  ],
  [
    "offer",
    /\b(offer letter|pleased to offer you (the|a|this) (position|role|job)|(extend|extending) (you )?an offer( of employment)?|offer of (employment|appointment)|appointment letter|job offer|letter of intent|compensation letter)\b/i,
  ],
  [
    "interview",
    /\b(interview (invitation|invite|scheduled|confirmation|details|slot|request|with)|(schedule|set up|arrange|book) (an|your|the|a) (interview|call|discussion|conversation)|(invite|inviting) you (to|for) (an |a |the )?(next round|interview|discussion|conversation|call|chat)|would like to (invite you|speak with you|talk to you|connect with you|discuss)|(share|confirm|let us know) your availability|(telephonic|phone|video|virtual|technical|hr|f2f|face[- ]to[- ]face|first|second|final) (interview|round|screening)|shortlisted (for|to)|been shortlisted|next round|move (you )?(forward|ahead) to the next)\b/i,
  ],
  [
    "assessment",
    /\b(online (assessment|test)|coding (test|challenge|assessment|round)|take[- ]home|assignment|hackerrank|codility|mettl|hackerearth|testgorilla|imocha|hirepro|amcat|shl|pymetrics|aptitude test|psychometric|case study|(complete|take|attempt) the (test|assessment|assignment|challenge))\b/i,
  ],
  [
    "applied",
    /\b(thank(s| you) for (applying|your application|your interest)|application (has been |was )?(received|submitted|sent)|we (have )?received your application|successfully applied|applied successfully|your application (for|to)|application confirmation|application was sent|indeed application|you (have )?applied (to|for)|items were sent to|we('ve| have) received your (resume|cv|profile)|thank you for (submitting|sharing) your (application|resume|cv|profile)|received your candidature)\b/i,
  ],
];
// Words that also appear in ordinary mail ("Unfortunately your order is late"). When one
// of these is the only match, the email also needs job wording, unless it comes from a
// hiring system. This keeps orders, newsletters and promotions out, even if someone
// forwards all of their mail by mistake.
const WEAK =
  /^(unfortunately|other candidates|assignment|case study|take[- ]home|shl|(been |were |was )?unsuccessful|next round|not (been )?considered|would like to (speak with you|talk to you|connect with you|discuss)|(share|confirm|let us know) your availability|(schedule|set up|arrange|book) (an|your|the|a) (call|discussion|conversation)|(invite|inviting) you (to|for) (an |a |the )?(discussion|conversation|call|chat)|(keep|retain) your .*|(closer|better|stronger) (match|fit|aligned)|(not|isn't|is not|wasn't|was not) .*(fit|match))$/i;
const JOB_CONTEXT =
  /\b(your application|applied|applying|candidate|candidacy|position|role|opening|vacancy|requisition|recruit(ment|er|ing)?|hiring (team|manager|process)|talent acquisition|resume|cv|job)\b/i;
// Job alerts and newsletters mention applying but are not about the user's own application.
const NOISE =
  /\b(newsletter|view (this email )?in (your )?browser|order (has been )?(shipped|delivered|confirmed)|your order|invoice|otp|one[- ]time password|webinar|% off|sale ends|job alert|jobs? (you may|you might|matching|recommended)|recommended jobs|new jobs for you|similar jobs|people also applied|unsubscribe from job alerts|is hiring\b|apply now\b|top jobs)\b/i;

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
  /\b(private limited|pvt\.? ltd\.?|limited|ltd\.?|llp|inc\.?|llc|corp(oration)?\.?|plc|gmbh|co\.)$/i;
const GENERIC_NAME =
  /\b(careers?|recruit(ing|ment|er|ers)?|talent( acquisition)?|hiring|hr|human resources|jobs?|team|no[- ]?reply|notifications?|workday|via|at|the)\b/gi;

function tidyCompany(value: string): string {
  let name = clean(value, 120)
    .replace(/^[\s"'“‘(]+|[\s"'”’).,!:;-]+$/g, "")
    .replace(/\s+(team|group)$/i, "");
  name = name.replace(LEGAL, "").trim();
  return name.length >= 2 && name.length <= 80 ? name : "";
}

/** Normalised key for matching an import to an existing application. */
export function companyKey(value: string): string {
  return value
    .toLowerCase()
    .replace(LEGAL, "")
    .replace(/[^a-z0-9]+/g, "");
}

function findCompany(subject: string, text: string, fromName: string, address: string): string {
  const sources = [subject, text.slice(0, 3000)];
  const patterns = [
    /\b(?:applying|application|applied|interest)\s+(?:to|at|with)\s+([A-Z][\w&.' -]{1,60}?)(?=[.,!:;\n]|\s+(?:for|has|is|was|and|we|-)\b|$)/,
    /\b(?:position|role|opening|opportunity)\s+(?:at|with)\s+([A-Z][\w&.' -]{1,60}?)(?=[.,!:;\n]|\s+(?:has|is|was|and|we|-)\b|$)/,
    // LinkedIn: "Your application was sent to HSBC". Indeed: "items were sent to HSBC".
    /\b(?:application was|were) sent to\s+([A-Z][\w&.' -]{1,60}?)(?=[.,!:;\n]|\s+(?:for|has|is|was|and|we|-)\b|$)/,
    // Naukri and others: "applied to Senior Analyst at HSBC".
    /\bapplied (?:to|for)\s+[^\n]{2,80}?\s+at\s+([A-Z][\w&.' -]{1,60}?)(?=[.,!:;\n]|\s+(?:has|is|was|and|we|-)\b|$)/,
    /\bcareers? at\s+([A-Z][\w&.' -]{1,60}?)(?=[.,!:;\n]|\s+(?:has|is|was|and|we|-)\b|$)/,
    /\bjoin(?:ing)?\s+([A-Z][\w&.' -]{1,60}?)(?=[.,!:;\n]|\s+(?:as|has|is|was|and|we|-)\b|$)/,
  ];
  for (const source of sources)
    for (const pattern of patterns) {
      const hit = pattern.exec(source);
      const name = hit && tidyCompany(hit[1]);
      if (name && !/^(our|the|us|you|your|a|an)$/i.test(name)) return name;
    }
  const display = tidyCompany(fromName.replace(GENERIC_NAME, " ").replace(/[@|•·-]+/g, " "));
  if (display) return display;
  const [local, domain = ""] = address.split("@");
  // Workday and similar systems often send from <company>@myworkday.com.
  if (portalFor(domain) && local && !/no-?reply|notification|alerts?|jobs?|mail/i.test(local))
    return tidyCompany(local.replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()));
  if (domain && !portalFor(domain) && !FREE_MAIL.test(domain)) {
    const parts = domain.split(".");
    const root =
      parts.length > 2 && /^(co|com|net|org)$/.test(parts.at(-2)!) ? parts.at(-3) : parts.at(-2);
    if (root) return root.charAt(0).toUpperCase() + root.slice(1);
  }
  return "";
}

function findRole(subject: string, text: string): string {
  const sources = [subject, text.slice(0, 3000)];
  const patterns = [
    /\b(?:for|to) the (?:position|role|post) of\s+([^\n.,;:!()]{2,80}?)(?=\s+(?:at|with|in)\b|[\n.,;:!()]|$)/i,
    /\b(?:for|to) the\s+([^\n.,;:!()]{2,80}?)\s+(?:position|role|opening|post|job)\b/i,
    /\b(?:application|applying|applied)\s+for\s+(?:the\s+)?([^\n.,;:!()]{2,80}?)(?=\s+(?:at|with|in|position|role)\b|\s[-–|]\s|[\n.,;:!()]|$)/i,
    /\b(?:position|role|job)\s*[:-]\s*([^\n.,;!()]{2,80})/i,
    /\bindeed application\s*:\s*([^\n,;!()]{2,80})/i,
  ];
  for (const pattern of patterns)
    for (const source of sources) {
      const hit = pattern.exec(source);
      const role = hit && clean(hit[1], 80).replace(/^(a|an|the)\s+/i, "");
      if (role && role.length >= 2 && !/^(us|you|your|our|it|this|position|role)$/i.test(role))
        return role;
    }
  return "";
}

const MACHINE_LOCAL =
  /^(no-?reply|do-?not-?reply|donotreply|notifications?|alerts?|careers?|jobs?|talent|recruit(ing|ment|er|ers)?|hr|hiring|apply|applications?|info|mailer|system|workday|support|team|hello)([._+-].*)?$/i;
const MACHINE_NAME =
  /\b(no[- ]?reply|careers?|recruit(ing|ment)?|talent|hiring|human resources|hr|jobs?|team|people|notifications?|workday|portal|system|applications?|india|global)\b/i;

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
  const subject = clean(input.subject, 300);
  const head = subject + "\n" + input.text.slice(0, 6000);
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

/** Reads one email and returns the facts, or null when it is not about the user's own application. */
export function classifyEmail(
  raw: EmailInput,
  now = new Date(),
  /** The user's own email address, to recognise applications they sent. */
  self = "",
): ImportDraft | null {
  const input = unwrapForward(raw);
  const own = parseAddress(input.from).address;
  if ((self && own === self.toLowerCase()) || input.to) {
    const sent = classifyOutgoing(input, self, now);
    if (sent) return sent;
    // Anything else the user wrote themselves is not about their application.
    if (self && own === self.toLowerCase()) return null;
  }
  const subject = clean(input.subject, 300);
  const text = input.text.slice(0, 20000);
  const head = subject + "\n" + text.slice(0, 6000);
  if (NOISE.test(subject) || (NOISE.test(head) && !/\byour application\b/i.test(head))) return null;
  const sender = parseAddress(input.from);
  const domain = domainOf(sender.address);
  const trusted = Boolean(portalFor(domain)) || JOB_CONTEXT.test(head);
  let kind: ImportKind | null = null;
  for (const [name, pattern] of PATTERNS) {
    const hits = head.match(new RegExp(pattern.source, "gi")) || [];
    if (hits.some((hit) => trusted || !WEAK.test(hit.trim()))) {
      kind = name;
      break;
    }
  }
  if (!kind) return null;
  return {
    kind,
    company: findCompany(subject, text, sender.name, sender.address),
    role: findRole(subject, text),
    portal: portalFor(domain),
    date: indiaDate(input.date, now),
    senderDomain: clean(domain, 120),
    subject: clean(subject, 200),
    ...sentBy(input.from, head),
  };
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

const STAGE_FOR: Record<ImportKind, Stage> = {
  applied: "Applied",
  assessment: "Assignment",
  interview: "Interviewing",
  offer: "Offer",
  rejected: "Rejected",
};
const RESULT_FOR: Partial<Record<ImportKind, string>> = { offer: "Offer", rejected: "Rejected" };
const DAY = 86400000;
const days = (from: string, to: string) =>
  Math.round((Date.parse(to + "T12:00:00Z") - Date.parse(from + "T12:00:00Z")) / DAY);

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
    const unknown = (value: string) => !value.trim() || value === "Role not stated";
    return same.find((record) =>
      role
        ? record.role.trim().toLowerCase() === role
        : unknown(record.role) && record.appliedDate === draft.date,
    );
  }
  return same.sort(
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
    agency: "",
    channel: draft.portal ? "Job portal" : "Email",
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
  if (!next.source && draft.portal) next.source = draft.portal;
  if (!next.coordinator && draft.person) next.coordinator = draft.person;
  if (draft.kind === "applied") {
    if (!next.appliedDate || draft.date < next.appliedDate) next.appliedDate = draft.date;
  } else {
    if (!next.lastContact || draft.date >= next.lastContact) next.lastContact = draft.date;
    next.nextUpdate = "";
    // Never move a closed application backwards because an older email arrived late.
    const closed = ["Offer", "Rejected", "Withdrawn"].includes(next.stage);
    if (!closed || draft.kind === "offer" || draft.kind === "rejected") {
      next.stage = STAGE_FOR[draft.kind];
      if (RESULT_FOR[draft.kind]) next.result = RESULT_FOR[draft.kind];
    }
    if (draft.kind === "interview") next.interviewed = true;
    if (draft.kind === "offer") next.offered = true;
  }
  const since =
    next.appliedDate && draft.kind !== "applied" ? days(next.appliedDate, draft.date) : -1;
  const via = draft.portal || draft.senderDomain || "email";
  const detail =
    (draft.outgoing
      ? `You applied by email (${draft.senderDomain || "email"}).`
      : `Imported from an email (${via}).`) +
    (since >= 0 ? ` ${since} day${since === 1 ? "" : "s"} after applying.` : "");
  if (next.events.length < 100)
    next.events.push({
      id: crypto.randomUUID(),
      date: draft.date,
      title: draft.outgoing ? "You applied" : KIND_LABEL[draft.kind],
      detail,
      ...(draft.outgoing
        ? { from: "you" as const }
        : draft.automated === undefined
          ? {}
          : { from: draft.automated ? ("automated" as const) : ("person" as const) }),
    });
  return next;
}
