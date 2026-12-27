import { useState } from "react";
import type { Interview } from "@/lib/types";
import { ownContacts, type ContactKind } from "@/lib/contacts";
import { prettyDate } from "./data";

/** Rows shown before "Show all". */
const SHOWN = 8;

/** The signed-in user's own HR contacts, agencies or interviewers. Private. */
export default function OwnContacts({
  records,
  kind,
  q,
}: {
  records: Interview[];
  kind: ContactKind;
  q: string;
}) {
  const [all, setAll] = useState(false);
  const search = q.trim().toLowerCase();
  const items = ownContacts(records, kind).filter((c) =>
    [c.name, c.company, c.via, c.linkedinUrl].join(" ").toLowerCase().includes(search),
  );
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, SHOWN);
  return (
    <section className="own8" aria-label="From your tracker">
      <h2>From your tracker</h2>
      <p>Only you can see this list. Nobody here is shown to other people because of it.</p>
      <ul>
        {shown.map((c) => (
          <li key={c.key}>
            <b>{c.name}</b>
            {` · ${c.company}`}
            {c.via && (kind === "agency" ? ` · contact: ${c.via}` : ` · via ${c.via}`)}
            <span>
              {[c.date && `${c.dateLabel} ${prettyDate(c.date, true)}`, ...c.facts]
                .filter(Boolean)
                .join(" · ")}
            </span>
            {c.role && <span>{c.role}</span>}
            {c.linkedinUrl && (
              <a className="subtle-link" href={c.linkedinUrl} target="_blank" rel="noreferrer">
                LinkedIn profile
              </a>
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
