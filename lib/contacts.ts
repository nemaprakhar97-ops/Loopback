// The people in the user's own tracker: HR contacts, agencies and interviewers, each
// with the company, the date and short factual notes. Shown only to that user.
// Every note comes from a field they filled in or an email they imported; their
// written notes are never quoted, and nothing here is sent anywhere.
import { isReply } from "./groups";
import type { Interview, Round } from "./types";

export type ContactKind = "hr" | "agency" | "interviewer";

export interface Contact {
  key: string;
  processId: string;
  name: string;
  company: string;
  role: string;
  /** Agency the person works for, or the HR contact when the entry is an agency. */
  via: string;
  linkedinUrl: string;
  /** The interview date for an interviewer when known, otherwise the last contact. */
  date: string;
  dateLabel: "Interview" | "Last contact" | "";
  facts: string[];
}

const FEEDBACK: Partial<Record<Round["feedback"], string>> = {
  "Not provided": "No feedback given",
  Generic: "Generic feedback",
  Actionable: "Useful feedback",
  "Unclear or contradictory": "Unclear feedback",
  "Did not reflect the discussion": "Feedback did not match the discussion",
  "Requested, no reply": "Asked for feedback, no reply",
};

const norm = (value: string) => value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");

const present = (values: (string | undefined | false)[]) =>
  values.filter((value): value is string => Boolean(value));

function lastContact(process: Interview): string {
  const replies = (process.events || [])
    .filter((e) => e.date && e.from !== "automated" && isReply(e) && !/^applic/i.test(e.title))
    .map((e) => e.date.slice(0, 10));
  return process.lastContact || replies.sort().at(-1) || "";
}

/** The latest interview step that names the person, so a date is never guessed. */
function interviewDate(process: Interview, name: string): string {
  return (
    (process.events || [])
      .filter((e) => e.date && /^interview$/i.test(e.title))
      .filter((e) =>
        ` ${norm(e.detail).replace(/[^\p{L}\p{N}]+/gu, " ")} `.includes(` ${norm(name)} `),
      )
      .map((e) => e.date.slice(0, 10))
      .sort()
      .at(-1) || ""
  );
}

function outcome(process: Interview): string[] {
  const how =
    process.stage === "No reply"
      ? "Stopped replying"
      : process.stage === "Rejected"
        ? "Application rejected"
        : process.stage === "Offer"
          ? "Offer made"
          : "";
  return present([how, process.quality && FEEDBACK[process.quality]]);
}

/** One line per person and application, most recent first. */
export function ownContacts(records: Interview[], kind: ContactKind): Contact[] {
  const list = records
    .filter((process) => !process.isDemo)
    .flatMap((process): Contact[] => {
      const base = {
        processId: process.id,
        company: process.company,
        role: process.role === "Role not stated" ? "" : process.role,
      };
      const last = lastContact(process);
      const lastLabel = last ? ("Last contact" as const) : ("" as const);
      const agency = process.agency.trim();
      const hr = process.coordinator.trim();
      if (kind !== "interviewer") {
        const name = kind === "agency" ? agency : hr;
        if (!name) return [];
        return [
          {
            ...base,
            key: `${process.id}:${kind}`,
            name,
            via: kind === "agency" ? hr : agency,
            linkedinUrl: kind === "hr" ? process.linkedinUrl : "",
            date: last,
            dateLabel: lastLabel,
            facts: present([kind === "hr" && "HR contact", ...outcome(process)]),
          },
        ];
      }
      return (process.rounds || []).flatMap((round, r) =>
        round.people
          // A recruiter's own screening call is already listed under HR.
          .filter((p) => p.name.trim() && norm(p.name) !== norm(hr))
          .map((p, i) => {
            const held = interviewDate(process, p.name);
            return {
              ...base,
              key: `${process.id}:${r}:${i}`,
              name: p.name.trim(),
              via: "",
              linkedinUrl: p.linkedinUrl || "",
              date: held || last,
              dateLabel: held ? ("Interview" as const) : lastLabel,
              facts: present([
                round.kind === "Interview" ? "Interviewer" : `${round.kind} round`,
                FEEDBACK[round.feedback],
              ]),
            };
          }),
      );
    });
  return list.sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
}
