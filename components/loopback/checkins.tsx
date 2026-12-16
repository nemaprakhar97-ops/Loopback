import { useState } from "react";
import type { Interview } from "@/lib/types";
import { answerCheckIn, checkIns, followUpMessage, type CheckInAnswer } from "@/lib/tracker";
import { dateAt, prettyDate } from "./data";

/** "Did they reply?" cards for processes where the candidate is waiting on a recruiter. */
export default function CheckIns({
  records,
  save,
  onGhosted,
}: {
  records: Interview[];
  save: (next: Interview, answer: CheckInAnswer) => Promise<void>;
  onGhosted: (process: Interview) => void;
}) {
  const [busy, setBusy] = useState("");
  const [copied, setCopied] = useState("");
  const [ghosted, setGhosted] = useState<Interview | null>(null);
  const today = dateAt();
  const items = checkIns(records, today).slice(0, 3);
  if (!items.length && !ghosted) return null;

  async function answer(process: Interview, choice: CheckInAnswer) {
    setBusy(process.id);
    try {
      const next = answerCheckIn(process, choice, today);
      await save(next, choice);
      if (choice === "ghosted") setGhosted(next);
    } finally {
      setBusy("");
    }
  }
  async function copy(process: Interview) {
    try {
      await navigator.clipboard.writeText(followUpMessage(process));
      setCopied(process.id);
    } catch {
      setCopied("");
    }
  }

  return (
    <section className="checkins" aria-label="Waiting on a reply">
      {ghosted && (
        <div className="checkin checkin-done">
          <p>
            <b>{ghosted.company}</b> is marked as no reply. Other candidates could use this before
            they spend hours on the same process.
          </p>
          <div className="actions">
            <button className="button primary" onClick={() => onGhosted(ghosted)}>
              Share how it went
            </button>
            <button className="button ghost" onClick={() => setGhosted(null)}>
              Not now
            </button>
          </div>
        </div>
      )}
      {items.map(({ process, reason, days }) => (
        <div className="checkin" key={process.id}>
          <p>
            <b>Did {process.company} reply?</b>{" "}
            {reason === "promised"
              ? `They said they'd update you by ${prettyDate(process.nextUpdate)}. That was ${days} day${days === 1 ? "" : "s"} ago.`
              : `No contact for ${days} days since ${prettyDate(process.lastContact || process.appliedDate)}.`}
            {process.isDemo ? " (Example)" : ""}
          </p>
          <div className="actions">
            <button
              className="button secondary"
              disabled={busy === process.id}
              onClick={() => answer(process, "replied")}
            >
              Yes, they replied
            </button>
            <button
              className="button secondary"
              disabled={busy === process.id}
              onClick={() => answer(process, "waiting")}
            >
              Not yet, remind me in 3 days
            </button>
            <button
              className="button secondary"
              disabled={busy === process.id}
              onClick={() => answer(process, "ghosted")}
            >
              No, I've stopped waiting
            </button>
            <button className="subtle-link" onClick={() => copy(process)}>
              {copied === process.id ? "Follow-up copied" : "Copy a follow-up message"}
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}
