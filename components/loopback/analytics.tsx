import { estimate } from "@/lib/types";
import { useState } from "react";
import type { Interview } from "@/lib/types";
import { dateAt } from "./data";
export const sources = [
  "LinkedIn",
  "Naukri",
  "Indeed",
  "iimjobs",
  "Glassdoor",
  "Foundit",
  "Instahyre",
  "Company website",
  "Referral",
  "Agency",
  "Campus",
  "Other",
];
const duration = (n: number) => Math.floor(n / 60) + "h " + (n % 60) + "m";
const total = (p: Interview) => estimate(p) + (p.timeLog || []).reduce((s, t) => s + t.minutes, 0);
export function summarize(records: Interview[], field: "company" | "source") {
  const groups = new Map<
    string,
    {
      name: string;
      n: number;
      minutes: number;
      interviews: number;
      offers: number;
      unknown: number;
    }
  >();
  for (const p of records) {
    const name = (p[field] || "Unassigned").trim().replace(/\s+/g, " "),
      key = name.toLowerCase();
    const row = groups.get(key) || { name, n: 0, minutes: 0, interviews: 0, offers: 0, unknown: 0 };
    row.n++;
    row.minutes += total(p);
    if (p.stage === "Offer" || p.offered) row.offers++;
    if (p.stage === "Interviewing" || p.interviewed === true) row.interviews++;
    else if (p.interviewed == null && !["Applied", "Screening"].includes(p.stage)) row.unknown++;
    groups.set(key, row);
  }
  return [...groups.values()].sort((a, b) => b.minutes - a.minutes);
}
export default function Analytics({
  records,
  save,
  demo,
  initial,
}: {
  records: Interview[];
  save: (p: Interview) => Promise<void>;
  demo: boolean;
  initial: string;
}) {
  const [id, set] = useState(initial),
    [by, sort] = useState<"interviews" | "offers">("interviews"),
    [days, range] = useState(0),
    [busy, lock] = useState(false);
  const p = records.find((x) => x.id === id) || records[0],
    rows = records.filter((x) => !days || x.appliedDate >= dateAt(1 - days)),
    companies = summarize(rows, "company"),
    portals = summarize(rows, "source").sort((a, b) => b[by] / b.n - a[by] / a.n || b.n - a.n),
    best = portals.find((x) => x.n >= 5 && x.name !== "Unassigned" && x[by]),
    max = companies[0]?.minutes || 1;
  async function update(next: Interview) {
    lock(true);
    try {
      await save(next);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="insights">
      <h1>Search analytics</h1>
      <p>
        {demo
          ? "Fictional workspace · Changes stay in this browser."
          : "Private · Only you can see this data."}
      </p>
      {p && (
        <section>
          <h2>Log time & outcomes</h2>
          <select aria-label="Application" value={p.id} onChange={(e) => set(e.target.value)}>
            {records.map((x) => (
              <option key={x.id} value={x.id}>
                {x.company} · {x.role}
              </option>
            ))}
          </select>
          <form
            key={p.id + JSON.stringify(p.timeLog) + p.source}
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget),
                minutes = Number(d.get("minutes"));
              void update({
                ...p,
                source: String(d.get("source")).trim(),
                interviewed: p.stage === "Interviewing" || d.has("interviewed"),
                offered: p.stage === "Offer" || d.has("offered"),
                timeLog: [
                  ...(p.timeLog || []),
                  ...(minutes
                    ? [
                        {
                          minutes,
                          activity: String(d.get("activity")),
                          date: String(d.get("date")),
                        },
                      ]
                    : []),
                ],
              });
            }}
          >
            <div className="actions">
              <label>
                Application source
                <input
                  name="source"
                  list="sources"
                  placeholder="e.g. Naukri"
                  maxLength={80}
                  defaultValue={p.source}
                />
              </label>
              <label>
                Activity
                <select name="activity">
                  {[
                    "Preparation",
                    "Interview",
                    "Assignment",
                    "Travel",
                    "Application",
                    "Follow-up",
                    "Other",
                  ].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                Date
                <input type="date" required name="date" defaultValue={dateAt()} max={dateAt()} />
              </label>
              <label>
                Minutes
                <input name="minutes" type="number" min="1" max="1440" placeholder="Optional" />
              </label>
            </div>
            <div className="actions">
              <label>
                <input
                  type="checkbox"
                  name="interviewed"
                  disabled={p.stage === "Interviewing"}
                  defaultChecked={p.interviewed || p.stage === "Interviewing"}
                />{" "}
                Reached interview
              </label>
              <label>
                <input
                  type="checkbox"
                  name="offered"
                  disabled={p.stage === "Offer"}
                  defaultChecked={p.offered || p.stage === "Offer"}
                />{" "}
                Received offer
              </label>
              <button className="button primary" disabled={busy}>
                Save entry
              </button>
            </div>
          </form>
          <details>
            <summary>Time log · {duration(total(p))}</summary>
            {estimate(p) > 0 && (
              <p>
                Interview entry · {duration(estimate(p))} including rounds. Edit in Tracker. Log
                only additional time here.
              </p>
            )}
            {p.timeLog?.map((t, i) => (
              <div className="actions" key={i}>
                {t.date} · {t.activity} · {duration(t.minutes)}{" "}
                <button
                  disabled={busy}
                  className="button secondary"
                  onClick={() => {
                    if (confirm("Remove this time entry?"))
                      void update({ ...p, timeLog: p.timeLog?.filter((_, j) => i !== j) });
                  }}
                >
                  Remove
                </button>
              </div>
            ))}
          </details>
        </section>
      )}
      <div className="actions">
        <select aria-label="Application period" onChange={(e) => range(+e.target.value)}>
          <option value="0">All applications</option>
          <option value="30">Applied in last 30 days</option>
          <option value="90">Applied in last 90 days</option>
        </select>
        <strong>
          {rows.length} applications · {duration(rows.reduce((s, x) => s + total(x), 0))} invested
        </strong>
      </div>
      <section>
        <h2>Which source converts best?</h2>
        <select aria-label="Rank by" onChange={(e) => sort(e.target.value as typeof by)}>
          <option value="interviews">Application to interview</option>
          <option value="offers">Application to offer</option>
        </select>
        <p>
          {best
            ? "Highest recorded rate among sources with 5+ applications (ties favour volume): " +
              best.name +
              " · " +
              best[by] +
              "/" +
              best.n
            : "No source with 5+ applications and a recorded conversion yet."}
        </p>
        <div className="table-scroll">
          <table className="interview-table">
            <thead>
              <tr>
                {["Source", "Applied", "Interviews", "Offers", "Time"].map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {portals.map((x) => (
                <tr key={x.name}>
                  <td>
                    {x.name}
                    {x.n < 5 ? " *" : ""}
                  </td>
                  <td>{x.n}</td>
                  {[x.interviews, x.offers].map((n, i) => (
                    <td key={i}>
                      {n}/{x.n} · {Math.round((100 * n) / x.n)}%
                    </td>
                  ))}
                  <td>{duration(x.minutes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          * Small sample. All applications count, including pending ones. Rates show recorded
          milestones so far. {portals.reduce((s, x) => s + x.unknown, 0)} later-stage records need
          interview history confirmed above. Unassigned sources are excluded from the headline.
        </p>
      </section>
      <section>
        <h2>Time by company</h2>
        <p>All logged activity for the selected applications. Waiting time is excluded.</p>
        {companies.map((x) => (
          <details key={x.name}>
            <summary>
              {x.name} · {duration(x.minutes)} · {x.n} role(s)
              <div style={{ background: "#edeafa", marginTop: 6 }}>
                <div
                  style={{ height: 8, background: "#795ac6", width: (100 * x.minutes) / max + "%" }}
                />
              </div>
            </summary>
            {rows
              .filter(
                (r) => r.company.trim().replace(/\s+/g, " ").toLowerCase() === x.name.toLowerCase(),
              )
              .map((r) => (
                <button
                  key={r.id}
                  className="button secondary"
                  onClick={() => {
                    set(r.id);
                    window.scrollTo(0, 0);
                  }}
                >
                  {r.role} · {duration(total(r))}
                </button>
              ))}
          </details>
        ))}
      </section>
    </div>
  );
}
