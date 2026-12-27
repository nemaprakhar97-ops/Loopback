import { useState, type FormEvent } from "react";
import type { Interview } from "@/lib/types";
import {
  fixRejection,
  ownWaits,
  waitText,
  type OwnWait,
  type RejectionFix,
} from "@/lib/response-times";

/** Rows shown before "Show all". */
const SHOWN = 8;

function summary({ process, time, waiting }: OwnWait): string {
  if (time)
    return [
      time.atsDays !== null && `Automated rejection: ${waitText(time.atsDays).toLowerCase()}`,
      time.personDays !== null &&
        `First reply from a person: ${waitText(time.personDays).toLowerCase()}`,
    ]
      .filter(Boolean)
      .join(" · ");
  if (waiting !== null)
    return waiting === 0 ? "Applied today" : `No answer yet · ${waitText(waiting).toLowerCase()}`;
  return process.interviewed ? "Rejected after interviews" : "Rejected";
}

function FixForm({ item, save }: { item: OwnWait; save: (next: Interview) => Promise<boolean> }) {
  const [draft, setDraft] = useState<RejectionFix>({
    sender: "automated",
    appliedDate: item.process.appliedDate,
    rejectedDate: "",
  });
  const [busy, setBusy] = useState(false);
  const real = draft.sender !== "none";
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const saved = await save(fixRejection(item.process, draft));
    // A saved entry moves out of this form, so only a failure needs the button back.
    if (!saved) setBusy(false);
  }
  return (
    <form className="own8-form" onSubmit={submit}>
      <label>
        Who sent the rejection?
        <select
          className="input"
          value={draft.sender}
          onChange={(e) => setDraft({ ...draft, sender: e.target.value as RejectionFix["sender"] })}
        >
          <option value="automated">An automatic email</option>
          <option value="person">A person</option>
          <option value="none">It wasn&apos;t a rejection</option>
        </select>
      </label>
      {real && item.fix?.appliedDate && (
        <label>
          When did you apply?
          <input
            className="input"
            type="date"
            required
            value={draft.appliedDate}
            onChange={(e) => setDraft({ ...draft, appliedDate: e.target.value })}
          />
        </label>
      )}
      {real && item.fix?.rejectedDate && (
        <label>
          When were you rejected?
          <input
            className="input"
            type="date"
            required
            min={draft.appliedDate || undefined}
            value={draft.rejectedDate}
            onChange={(e) => setDraft({ ...draft, rejectedDate: e.target.value })}
          />
        </label>
      )}
      <button className="button primary" disabled={busy}>
        Save
      </button>
    </form>
  );
}

/** The signed-in user's own applications, above the public company cards. Private. */
export default function OwnWaits({
  records,
  today,
  q,
  save,
}: {
  records: Interview[];
  today: string;
  q: string;
  save: (next: Interview) => Promise<boolean>;
}) {
  const [all, setAll] = useState(false);
  const items = ownWaits(records, today).filter((w) =>
    w.process.company.toLowerCase().includes(q.trim().toLowerCase()),
  );
  if (!items.length) return null;
  const toFix = items.filter((w) => w.fix).length;
  const shown = all ? items : items.slice(0, Math.max(SHOWN, toFix));
  return (
    <section className="own8" aria-label="From your tracker">
      <h2>From your tracker</h2>
      <p>
        Only you can see this list.
        {toFix > 0 &&
          ` ${toFix} ${toFix === 1 ? "rejection needs" : "rejections need"} a detail from you before the wait can be measured.`}
      </p>
      <ul>
        {shown.map((item) => (
          <li key={item.process.id}>
            <b>{item.process.company}</b>
            {item.process.role !== "Role not stated" && ` · ${item.process.role}`}
            <span>{summary(item)}</span>
            {item.fix && (
              <details>
                <summary>Add the missing detail</summary>
                <FixForm item={item} save={save} />
              </details>
            )}
          </li>
        ))}
      </ul>
      {shown.length < items.length && (
        <button className="button secondary" onClick={() => setAll(true)}>
          Show all {items.length}
        </button>
      )}
    </section>
  );
}
