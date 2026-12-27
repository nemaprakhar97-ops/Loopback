import type { ExperienceReview, Interview } from "@/lib/types";
import { companyResponses, type CompanyResponses } from "@/lib/response-times";

export function dateAt(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function makeExamples(): Interview[] {
  const rows = [
    {
      company: "Northstar Labs",
      role: "Product Analyst",
      coordinator: "Kavya Iyer",
      agency: "Harbour Talent",
      stage: "Interviewing",
      channel: "WhatsApp",
      start: -18,
      last: -6,
      next: -2,
      notes: "Ask about the product team's priorities for the next quarter.",
    },
    {
      company: "Forma Studio",
      role: "Strategy Associate",
      coordinator: "Rohan Kulkarni",
      agency: "",
      stage: "Assignment",
      channel: "Email",
      start: -13,
      last: -2,
      next: 1,
      notes: "Case study submitted. Save a copy of the final presentation.",
    },
    {
      company: "Orbit Analytics",
      role: "Business Analyst",
      coordinator: "Zoya Khan",
      agency: "People & Co.",
      stage: "Screening",
      channel: "LinkedIn",
      start: -9,
      last: -3,
      next: 0,
      notes: "Interested in the customer insights team.",
    },
    {
      company: "Kindred Health",
      role: "Operations Associate",
      coordinator: "Ananya Rao",
      agency: "",
      stage: "Applied",
      channel: "Referral",
      start: -5,
      last: -5,
      next: 3,
      notes: "A referral introduction. No interview arranged yet.",
    },
    {
      company: "Paperplane",
      role: "Growth Analyst",
      coordinator: "Arjun Sethi",
      agency: "",
      stage: "Offer",
      channel: "Email",
      start: -28,
      last: -1,
      next: 4,
      notes: "Review the offer details and prepare questions about the role.",
    },
    {
      company: "Alto Financial",
      role: "Research Associate",
      coordinator: "Neha Menon",
      agency: "Harbour Talent",
      stage: "Rejected",
      channel: "WhatsApp",
      start: -26,
      last: -4,
      next: 0,
      notes: "Clear closure after the final round. Feedback was useful for future interviews.",
    },
  ];
  return rows.map((row, i) => ({
    id: `demo-${i + 1}`,
    source: ["Naukri", "LinkedIn", "Indeed", "Naukri", "LinkedIn", "Naukri"][i],
    interviewed: [true, false, false, false, true, true][i],
    timeLog: [
      { date: dateAt(row.last), activity: "Preparation", minutes: [90, 160, 25, 10, 235, 175][i] },
    ],
    company: row.company,
    role: row.role,
    coordinator: row.coordinator,
    agency: row.agency,
    stage: row.stage as Interview["stage"],
    channel: row.channel as Interview["channel"],
    linkedinUrl: "",
    appliedDate: dateAt(row.start),
    lastContact: dateAt(row.last),
    nextUpdate: ["Rejected", "Withdrawn"].includes(row.stage) ? "" : dateAt(row.next),
    notes: row.notes,
    events: [
      {
        id: `demo-event-${i}-1`,
        date: dateAt(row.start),
        title: "Process started",
        detail: `First contact through ${row.channel}.`,
      },
      {
        id: `demo-event-${i}-2`,
        date: dateAt(row.last),
        title: row.stage === "Rejected" ? "Decision received" : "Latest conversation",
        detail:
          row.stage === "Rejected"
            ? "The coordinator shared a decision and role-specific feedback."
            : "Recorded the latest update and next step.",
      },
    ],
    isDemo: true,
  }));
}
/** Fictional response times, computed the same way as real ones. */
export function makeExampleResponses(): CompanyResponses[] {
  const rows: [string, string, string, number | null, number | null][] = [
    ["a", "Alto Financial", "Research Associate", 61, null],
    ["b", "Alto Financial", "Research Associate", 91, null],
    ["c", "Alto Financial", "Credit Analyst", null, 9],
    ["a", "Northstar Labs", "Product Analyst", 6, null],
    ["b", "Northstar Labs", "Product Analyst", null, 21],
    ["a", "Paperplane", "Growth Analyst", null, 3],
  ];
  return companyResponses(
    rows.map(([owner, company, role, atsDays, personDays]) => ({
      owner,
      company,
      role,
      atsDays,
      personDays,
    })),
  );
}
export function makeExampleReviews(): ExperienceReview[] {
  const examples = makeExamples();
  const definitions = [
    {
      index: 5,
      rating: 5,
      title: "A clear answer, even though it was a no",
      comment:
        "Neha called a day after the final round. She said my market sizing was fine but I’d missed the distributor margins. That was useful for the next case I worked on.",
      promised: "yes",
      onTime: "yes",
      closure: "yes",
      feedback: "Actionable",
    },
    {
      index: 0,
      rating: 2,
      title: "Still waiting after the promised update",
      comment:
        "Kavya said I’d hear back by Friday after the second round. I sent one WhatsApp message on Monday. It’s Tuesday now and I’m still waiting for a revised date.",
      promised: "yes",
      onTime: "no",
      closure: "ongoing",
      feedback: "None",
    },
    {
      index: 4,
      rating: 4,
      title: "Thoughtful coordination from start to finish",
      comment:
        "I had to travel from Noida to Gurugram for the final round. Arjun told me the evening before that the panel had moved it online, which saved me a trip. He also explained the variable pay over a call.",
      promised: "yes",
      onTime: "yes",
      closure: "yes",
      feedback: "Not requested",
    },
    {
      index: 1,
      rating: 4,
      title: "A useful brief and realistic expectations",
      comment:
        "I got the case on Thursday evening. Rohan confirmed I could submit on Monday because I was working on Friday. He acknowledged the deck and said the panel would review it on Wednesday.",
      promised: "yes",
      onTime: "yes",
      closure: "ongoing",
      feedback: "Not requested",
    },
  ];
  const samples: ExperienceReview[] = definitions.map((definition, i) => {
    const interview = examples[definition.index];
    return {
      id: `demo-review-${i + 1}`,
      processId: interview.id,
      company: interview.company,
      role: interview.role,
      coordinator: interview.coordinator,
      linkedinUrl: "",
      agency: interview.agency,
      channel: interview.channel,
      period: dateAt(-10).slice(0, 7),
      rating: definition.rating,
      promised: definition.promised as ExperienceReview["promised"],
      onTime: definition.onTime as ExperienceReview["onTime"],
      closure: definition.closure as ExperienceReview["closure"],
      feedback: definition.feedback as ExperienceReview["feedback"],
      outcome: interview.stage,
      title: definition.title,
      comment: definition.comment,
      isDemo: true,
      evidence: "Self-reported",
      createdAt: new Date(Date.now() - i * 86400000 * 3).toISOString(),
    };
  });
  samples[1].rounds = [
    {
      kind: "Functional",
      result: "Qualified",
      feedback: "Actionable",
      minutes: 0,
      people: [
        { name: "Sahil Batra", rating: 4, conduct: "Respectful", balance: "Flexible hours" },
      ],
    },
    {
      kind: "Panel",
      result: "No response",
      feedback: "Requested, no reply",
      minutes: 0,
      people: [
        { name: "Riya Basu", rating: 3, conduct: "Neutral", balance: "Late hours expected" },
      ],
    },
  ];
  return [
    ...samples,
    ...[
      [
        "Operations analyst",
        "A call the day after the panel",
        "Kavya called the next morning with the decision. She pointed out where my cost estimate missed the delivery charges.",
      ],
      [
        "Credit analyst",
        "Clear timeline for the second round",
        "The panel moved my slot twice. Kavya checked my availability each time and confirmed the final result on Friday as promised.",
      ],
      [
        "Product associate",
        "Feedback on the case exercise",
        "I received a short email with the result. When I asked for more detail, Kavya explained which metrics the panel expected in my case.",
      ],
    ].map(([role, title, comment], i): ExperienceReview => ({
      ...samples[1],
      id: "demo-extra-" + i,
      processId: "sample-only-" + i,
      role,
      title,
      comment,
      rating: 4,
      closure: "yes",
      onTime: "yes",
      feedback: i === 1 ? "Generic" : "Actionable",
      outcome: "Rejected",
      rounds: [],
    })),
  ];
}
export function initials(value: string) {
  return (
    value
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0])
      .join("")
      .toUpperCase() || "?"
  );
}
export function prettyDate(value: string, withYear = false) {
  if (!value) return "Not set";
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en", {
        day: "numeric",
        month: "short",
        ...(withYear ? { year: "numeric" } : {}),
      });
}
export function dueText(value: string) {
  if (!value) return "No date set";
  const days = Math.round(
    (new Date(`${value}T12:00:00`).getTime() - new Date(`${dateAt()}T12:00:00`).getTime()) /
      86400000,
  );
  if (days === 0) return "Due today";
  if (days === 1) return "Tomorrow";
  if (days < 0) return `${Math.abs(days)}d overdue`;
  return `In ${days} days`;
}
export function personKey(review: ExperienceReview) {
  return (
    review.linkedinUrl.toLowerCase().replace(/\/$/, "") ||
    [review.coordinator, review.agency || review.company]
      .map((x) => x.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " "))
      .join("|")
  );
}
export function emptyInterview(): Interview {
  return {
    id: "",
    company: "",
    role: "",
    stage: "Applied",
    coordinator: "",
    linkedinUrl: "",
    agency: "",
    channel: "Email",
    appliedDate: dateAt(),
    lastContact: "",
    nextUpdate: "",
    notes: "",
    events: [],
  };
}
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((c === "\n" || c === "\r") && !quoted) {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(value);
      if (row.some((v) => v.trim())) rows.push(row);
      row = [];
      value = "";
    } else value += c;
  }
  if (quoted) throw new Error("This CSV has an unclosed quoted field.");
  row.push(value);
  if (row.some((v) => v.trim())) rows.push(row);
  return rows;
}
export const CSV_FIELDS = [
  "company",
  "role",
  "stage",
  "coordinator",
  "linkedinUrl",
  "agency",
  "channel",
  "source",
  "appliedDate",
  "lastContact",
  "nextUpdate",
  "notes",
] as const;
export function csvText(rows: Interview[]) {
  const cell = (value: string) =>
    '"' + (/^[=+@-]/.test(value) ? "'" + value : value).replaceAll('"', '""') + '"';
  return (
    "\uFEFF" +
    [
      CSV_FIELDS.join(","),
      ...rows.map((row) => CSV_FIELDS.map((field) => cell(row[field] || "")).join(",")),
    ].join("\r\n")
  );
}
