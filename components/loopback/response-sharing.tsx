import { useEffect, useState } from "react";
import type { Interview } from "@/lib/types";
import { responseTimeFor, unmeasuredRejection, waitText } from "@/lib/response-times";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** Remembers, in this browser only, that the full notice was read. */
const READ_KEY = "loopback.response-notice.v1";

interface Status {
  sharing: boolean;
  /** The server has recorded that this account was shown the notice. */
  noticed: boolean;
}
async function send(action?: "start" | "enable" | "disable"): Promise<Status> {
  const response = await fetch(
    "/api/response-times",
    action && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    },
  );
  const data = (await response.json()) as Status & { error?: string };
  if (!response.ok) throw new Error(data.error || "Please try again.");
  return data;
}

/**
 * Tells the user that their waiting times count, anonymously, in the public company
 * averages, and lets them turn it off. Counting starts only once this notice is on screen.
 */
export default function ResponseSharing({
  records,
  notify,
  onChange,
}: {
  records: Interview[];
  notify: (text: string, error?: boolean) => void;
  /** Called after sharing starts or stops, so public numbers can be reloaded. */
  onChange: (sharing: boolean) => void;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(true);
  useEffect(() => {
    let live = true;
    try {
      setOpen(localStorage.getItem(READ_KEY) !== "1");
    } catch {}
    send()
      .then((r) => live && setStatus(r))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  // The first time, show the whole notice, then start counting.
  const first = status !== null && !status.noticed;
  useEffect(() => {
    if (!first) return;
    setOpen(true);
    send("start").then(
      (r) => {
        setStatus(r);
        onChange(r.sharing);
      },
      () => {},
    );
  }, [first]);
  if (!status) return null;

  const items = records.flatMap((p) => {
    const time = responseTimeFor(p);
    return time ? [{ id: p.id, ...time }] : [];
  });
  const missing = records.filter(unmeasuredRejection).length;
  const on = status.sharing || first;

  function close() {
    try {
      localStorage.setItem(READ_KEY, "1");
    } catch {}
    setOpen(false);
  }
  async function change(action: "enable" | "disable") {
    setBusy(true);
    try {
      const result = await send(action);
      setStatus(result);
      onChange(result.sharing);
      close();
      notify(
        result.sharing
          ? "Thank you. Your waiting times count in the company averages again."
          : "Turned off. Your waiting times were removed from the company averages.",
      );
    } catch (error) {
      notify((error as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  if (!open)
    return (
      <section className="resp-share resp-share-small" aria-label="Your waiting times">
        <span>
          {on ? "Your waiting times help other candidates." : "Your waiting times are not shared."}
        </span>
        <button className="subtle-link" onClick={() => setOpen(true)}>
          {on ? "How it works or turn off" : "How it works or turn on"}
        </button>
      </section>
    );
  return (
    <section className="resp-share" aria-label="Your waiting times">
      <h2>{on ? "Your waiting times help other candidates" : "Your waiting times are off"}</h2>
      <p>
        <b>Your tracker is private. Nobody else can open it.</b>{" "}
        {on ? "Loopback only counts" : "When this is on, Loopback only counts"} how many days each
        company took to reject you or reply, and adds that number to the{" "}
        <a href="/#community">company&apos;s average</a> automatically.
      </p>
      <ul className="resp-points">
        <li>
          <b>No personal details.</b> Only the company, the role and the waiting time are used,
          never your name, email, dates, notes or recruiter&apos;s name.
        </li>
        <li>
          <b>You help others.</b> Candidates can see which companies leave people waiting before
          they give them their time.
        </li>
        <li>
          <b>Nobody profits from you.</b> Your data is never sold, and companies can&apos;t pay to
          change these numbers.
        </li>
        <li>
          <b>If you are the only one</b> for a company, the figure comes from your wait alone. It is
          rounded and marked &quot;1 candidate&quot;.
        </li>
      </ul>
      {items.length > 0 && (
        <details>
          <summary>
            See exactly what {on ? "counts" : "would count"} ({items.length})
          </summary>
          <ul>
            {items.map((item) => (
              <li key={item.id}>
                <b>{item.company}</b>
                {item.role && ` · ${item.role}`}
                <span>
                  {[
                    item.atsDays !== null &&
                      `automated rejection: ${waitText(item.atsDays).toLowerCase()}`,
                    item.personDays !== null &&
                      `first reply from a person: ${waitText(item.personDays).toLowerCase()}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {missing > 0 && (
        <p className="hint">
          {plural(missing, "rejection")} can&apos;t be measured, because the application date or who
          sent the rejection is missing. Edit the application to add its date, or use Log update:
          title &quot;Rejected&quot;, the day it came and who sent it.
        </p>
      )}
      <div className="actions">
        {on ? (
          <>
            <button className="button primary" onClick={close}>
              Got it
            </button>
            <button
              className="button secondary"
              disabled={busy || first}
              onClick={() => change("disable")}
            >
              Turn off
            </button>
          </>
        ) : (
          <>
            <button className="button primary" disabled={busy} onClick={() => change("enable")}>
              Turn on
            </button>
            <button className="button secondary" onClick={close}>
              Close
            </button>
          </>
        )}
      </div>
    </section>
  );
}
