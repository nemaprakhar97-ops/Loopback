import type { ExperienceReview, Interview } from "@/lib/types";

export function dateAt(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function makeExamples(): Interview[] {
  const rows = [
    { company: "Northstar Labs", role: "Product Analyst", coordinator: "Avery Morgan", agency: "Harbour Talent", stage: "Interviewing", channel: "WhatsApp", start: -18, last: -6, next: -2, notes: "Ask about the product team's priorities for the next quarter." },
    { company: "Forma Studio", role: "Strategy Associate", coordinator: "Jordan Ellis", agency: "", stage: "Assignment", channel: "Email", start: -13, last: -2, next: 1, notes: "Case study submitted. Save a copy of the final presentation." },
    { company: "Orbit Analytics", role: "Business Analyst", coordinator: "Riley Chen", agency: "People & Co.", stage: "Screening", channel: "LinkedIn", start: -9, last: -3, next: 0, notes: "Interested in the customer insights team." },
    { company: "Kindred Health", role: "Operations Associate", coordinator: "Taylor Brooks", agency: "", stage: "Applied", channel: "Referral", start: -5, last: -5, next: 3, notes: "A referral introduction. No interview arranged yet." },
    { company: "Paperplane", role: "Growth Analyst", coordinator: "Sam Rivera", agency: "", stage: "Offer", channel: "Email", start: -28, last: -1, next: 4, notes: "Review the offer details and prepare questions about the role." },
    { company: "Alto Financial", role: "Research Associate", coordinator: "Casey Reed", agency: "Harbour Talent", stage: "Rejected", channel: "WhatsApp", start: -26, last: -4, next: 0, notes: "Clear closure after the final round. Feedback was useful for future interviews." },
  ];
  return rows.map((row, i) => ({
    id: `demo-${i + 1}`,source:["Naukri","LinkedIn","Indeed","Naukri","LinkedIn","Naukri"][i],interviewed:[true,false,false,false,true,true][i],timeLog:[{date:dateAt(row.last),activity:"Preparation",minutes:[90,160,25,10,235,175][i]}], company: row.company, role: row.role, coordinator: row.coordinator,
    agency: row.agency, stage: row.stage as Interview["stage"], channel: row.channel as Interview["channel"],
    linkedinUrl: "", appliedDate: dateAt(row.start), lastContact: dateAt(row.last),
    nextUpdate: ["Rejected", "Withdrawn"].includes(row.stage) ? "" : dateAt(row.next), notes: row.notes,
    events: [
      { id: `demo-event-${i}-1`, date: dateAt(row.start), title: "Process started", detail: `First contact through ${row.channel}.` },
      { id: `demo-event-${i}-2`, date: dateAt(row.last), title: row.stage === "Rejected" ? "Decision received" : "Latest conversation", detail: row.stage === "Rejected" ? "The coordinator shared a decision and role-specific feedback." : "Recorded the latest update and next step." },
    ], isDemo: true,
  }));
}
export function makeExampleReviews(): ExperienceReview[] {
  const examples = makeExamples();
  const definitions = [
    { index: 5, rating: 5, title: "A clear answer, even though it was a no", comment: "I did not get the role, but Casey kept me informed after both interviews. The final response included specific feedback about my research exercise, which helped me prepare for the next process.", promised: "yes", onTime: "yes", closure: "yes", feedback: "Actionable" },
    { index: 0, rating: 2, title: "Still waiting after the promised update", comment: "An update was promised after the second interview. I followed up once on WhatsApp and have not recorded a reply yet. I would have appreciated a revised timeline, even if the decision was still pending.", promised: "yes", onTime: "no", closure: "ongoing", feedback: "None" },
    { index: 4, rating: 4, title: "Thoughtful coordination from start to finish", comment: "The interview schedule and next steps were explained clearly. One interview was moved, but I received advance notice. The coordinator was approachable when I had questions about the offer.", promised: "yes", onTime: "yes", closure: "yes", feedback: "Not requested" },
    { index: 1, rating: 4, title: "A useful brief and realistic expectations", comment: "Jordan explained the assignment and the expected turnaround before I started. There is no final decision yet, but communication has been consistent and I know when the next update is due.", promised: "yes", onTime: "yes", closure: "ongoing", feedback: "Not requested" },
  ];
  return definitions.map((definition, i) => {
    const interview = examples[definition.index];
    return {
      id: `demo-review-${i + 1}`, processId: interview.id, company: interview.company, role: interview.role,
      coordinator: interview.coordinator, linkedinUrl: "", agency: interview.agency, channel: interview.channel,
      period: dateAt(-10).slice(0, 7), rating: definition.rating,
      promised: definition.promised as ExperienceReview["promised"], onTime: definition.onTime as ExperienceReview["onTime"],
      closure: definition.closure as ExperienceReview["closure"], feedback: definition.feedback as ExperienceReview["feedback"],
      outcome: interview.stage, title: definition.title, comment: definition.comment, isDemo: true,
      evidence: "Self-reported", createdAt: new Date(Date.now() - i * 86400000 * 3).toISOString(),
    };
  });
}
export function initials(value: string) { return value.trim().split(/\s+/).slice(0, 2).map(s => s[0]).join("").toUpperCase() || "?"; }
export function prettyDate(value: string, withYear = false) {
  if (!value) return "Not set";
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });
}
export function dueText(value: string) {
  if (!value) return "No date set";
  const days = Math.round((new Date(`${value}T12:00:00`).getTime() - new Date(`${dateAt()}T12:00:00`).getTime()) / 86400000);
  if (days === 0) return "Due today";
  if (days === 1) return "Tomorrow";
  if (days < 0) return `${Math.abs(days)}d overdue`;
  return `In ${days} days`;
}
export function personKey(review: ExperienceReview) { return (review.linkedinUrl || review.coordinator.toLowerCase().trim()) + "|" + review.company.toLowerCase().trim(); }
export function emptyInterview(): Interview {
  return { id: "", company: "", role: "", stage: "Applied", coordinator: "", linkedinUrl: "", agency: "", channel: "Email", appliedDate: dateAt(), lastContact: "", nextUpdate: "", notes: "", events: [] };
}
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let value = ""; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') { if (quoted && text[i + 1] === '"') { value += '"'; i++; } else quoted = !quoted; }
    else if (c === "," && !quoted) { row.push(value); value = ""; }
    else if ((c === "\n" || c === "\r") && !quoted) { if (c === "\r" && text[i + 1] === "\n") i++; row.push(value); if (row.some(v => v.trim())) rows.push(row); row = []; value = ""; }
    else value += c;
  }
  if (quoted) throw new Error("This CSV has an unclosed quoted field.");
  row.push(value); if (row.some(v => v.trim())) rows.push(row);
  return rows;
}
export const CSV_FIELDS = ["company", "role", "stage", "coordinator", "linkedinUrl", "agency", "channel", "source", "appliedDate", "lastContact", "nextUpdate", "notes"] as const;
export function csvText(rows: Interview[]) {
  const cell = (value: string) => '"' + (/^[=+@-]/.test(value) ? "'" + value : value).replaceAll('"', '""') + '"';
  return "\uFEFF" + [CSV_FIELDS.join(","), ...rows.map(row => CSV_FIELDS.map(field => cell(row[field] || "")).join(","))].join("\r\n");
}
