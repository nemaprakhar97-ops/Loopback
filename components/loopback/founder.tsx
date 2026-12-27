"use client";
import { useState, useEffect } from "react";
const labels: Record<string, string> = {
  individual_opened: "Recruiter profile opened",
  agency_opened: "Agency profile opened",
  interviewer_opened: "Interviewer profile opened",
  quick_saved: "Quick entry saved",
  detailed_saved: "Detailed entry saved",
  home: "Homepage",
  journal: "Tracker",
  analytics: "Search analytics",
  community: "Recruiter reviews",
  managers: "Manager reviews",
  prep: "Interview prep",
  about: "About",
  review: "Review form",
  interview_saved: "New interview saved",
  time_logged: "Time entry added",
  recruiter_shared: "Recruiter review shared",
  manager_submitted: "Manager review submitted",
  manager_search: "Manager search",
  recruiter_search: "Recruiter search",
  questions_copied: "Questions copied",
  draft_copied: "Follow-up copied",
  prep_changed: "Prep topics changed",
  csv_imported: "Spreadsheet imported",
  demo_edited: "Demo edited",
  nudge_shown: "Interview pop-up shown",
  nudge_saved: "Interview pop-up answered",
  nudge_dismissed: "Interview pop-up: later or never",
};
type Metrics = {
  start: string;
  today: string;
  totals: { browsers: number; accounts: number; returningBrowsers: number };
  inventory: Record<string, number>;
  daily: { day: string; browsers: number; accounts: number }[];
  features: { feature: string; browsers: number; hits: number }[];
  feedback: {
    id: string;
    feature: string;
    day: string;
    kind: string;
    message: string;
    done: number;
  }[];
};
export default function Founder() {
  const [days, period] = useState(7),
    [version, refresh] = useState(0),
    [data, set] = useState<Metrics>(),
    [error, fail] = useState("");
  useEffect(() => {
    let live = true;
    set(undefined);
    fail("");
    fetch("/api/beta?days=" + days, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const d = await r.json();
        if (live) set(d as Metrics);
      })
      .catch(() => {
        if (live) fail("Could not load founder data. Check your moderator sign-in and retry.");
      });
    return () => {
      live = false;
    };
  }, [days, version]);
  async function change(id: string, done: boolean) {
    try {
      const r = await fetch("/api/beta", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, done }),
      });
      if (!r.ok) throw Error();
      refresh((v) => v + 1);
    } catch {
      fail("Could not change feedback status.");
    }
  }
  const peak = Math.max(1, ...(data?.daily.map((d) => d.browsers) || []));
  return (
    <section className="founder">
      <div className="heading-row">
        <h1 className="page-heading">Founder dashboard</h1>
        <div className="actions">
          {[1, 7, 30].map((n) => (
            <button
              key={n}
              className={"button " + (days === n ? "primary" : "secondary")}
              onClick={() => period(n)}
            >
              {n === 1 ? "Today" : n + " days"}
            </button>
          ))}
          <button className="button secondary" onClick={() => refresh((v) => v + 1)}>
            Refresh
          </button>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {!data && !error && "Loading activity…"}
      {data && (
        <>
          <p>
            {data.start} – {data.today} · India time · Live app only
          </p>
          <div className="boards">
            {[
              ["Distinct browsers", data.totals.browsers],
              ["Signed-in accounts", data.totals.accounts],
              ["Browsers active on 2+ days", days === 1 ? "—" : data.totals.returningBrowsers],
              ["Open feedback · all time", data.inventory.open],
            ].map(([label, value]) => (
              <article key={label}>
                {label}
                <strong>{value}</strong>
              </article>
            ))}
          </div>
          <div className="panes">
            <article>
              <h2>Feature use</h2>
              <p>Distinct browsers and total interactions</p>
              {!data.features.length
                ? "No activity recorded yet."
                : data.features.map((f) => (
                    <div className="statline" key={f.feature}>
                      <span>{labels[f.feature]}</span>
                      <b>
                        {f.browsers} · {f.hits} {f.feature.includes("_") ? "actions" : "views"}
                      </b>
                    </div>
                  ))}
            </article>
            <article>
              <h2>Daily activity</h2>
              <p>Browsers · signed-in accounts</p>
              {!data.daily.length
                ? "Waiting for the first visit"
                : data.daily.map((d) => (
                    <div className="statline" key={d.day}>
                      <span>{d.day}</span>
                      <i style={{ width: (40 * d.browsers) / peak + "%" }} />
                      <b>
                        {d.browsers} · {d.accounts}
                      </b>
                    </div>
                  ))}
            </article>
          </div>
          <article>
            <h2>Current records across all accounts</h2>
            <p>
              {data.inventory.owners} tracker users · {data.inventory.interviews} saved applications
              · {data.inventory.reviews} visible recruiter reviews · {data.inventory.pending}{" "}
              manager reviews awaiting moderation
            </p>
          </article>
          <p>
            Usage starts at installation. A browser can represent more than one person, and a person
            can use multiple browsers. Activity excludes signed-in moderators and opted-out visits.
            Demo views count. Completed actions are browser reports. Current records include
            moderator contributions.
          </p>
          <h2>Feedback inbox</h2>
          <p>All dates · up to 100 messages, open first</p>
          {!data.feedback.length && (
            <article>No feedback yet. Visitors can use Feedback on any app page.</article>
          )}
          {data.feedback.map((f) => (
            <article key={f.id}>
              <b>
                {f.kind} · {labels[f.feature]} · {f.day} · {f.done ? "Resolved" : "Open"}
              </b>
              <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{f.message}</p>
              <button className="button secondary" onClick={() => change(f.id, !f.done)}>
                {f.done ? "Reopen" : "Mark resolved"}
              </button>
            </article>
          ))}
        </>
      )}
    </section>
  );
}
