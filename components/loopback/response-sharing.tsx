import { useEffect, useState } from "react";
import type { Interview } from "@/lib/types";
import { responseTimeFor, unmeasuredRejection, waitText } from "@/lib/response-times";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

async function send(init?: RequestInit): Promise<{ sharing: boolean }> {
  const response = await fetch("/api/response-times", {
    ...init,
    headers: { "Content-Type": "application/json" },
  });
  const data = (await response.json()) as { sharing: boolean; error?: string };
  if (!response.ok) throw new Error(data.error || "Please try again.");
  return data;
}

/**
 * Asks once whether this tracker's response times may count in the public company averages,
 * showing exactly what would be shared. After that every new rejection or reply counts by
 * itself until the user stops.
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
  const [sharing, setSharing] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    send()
      .then((r) => live && setSharing(r.sharing))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const items = records.flatMap((p) => {
    const time = responseTimeFor(p);
    return time ? [{ id: p.id, ...time }] : [];
  });
  const missing = records.filter(unmeasuredRejection).length;
  if (sharing === null || (!sharing && !items.length && !missing)) return null;

  async function change(action: "enable" | "disable") {
    setBusy(true);
    try {
      const result = await send({
        method: "POST",
        body: JSON.stringify({ action, consent: action === "enable" }),
      });
      setSharing(result.sharing);
      onChange(result.sharing);
      notify(
        result.sharing
          ? "Thank you. Your response times now count in the company averages."
          : "Stopped. Your response times were removed from the company averages.",
      );
    } catch (error) {
      notify((error as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="resp-share" aria-label="Share response times">
      <h2>{sharing ? "You're sharing response times" : "How long do companies take to reject?"}</h2>
      <p>
        {sharing ? (
          <>
            {plural(items.length, "application")} of yours {items.length === 1 ? "counts" : "count"}{" "}
            in the <a href="/#community">company response times</a>. New rejections and replies are
            added automatically.
          </>
        ) : (
          <>
            Loopback can measure it from your tracker. Share your waiting times and other candidates
            will know what to expect. After you agree, new ones are added automatically.
          </>
        )}
      </p>
      {items.length > 0 && (
        <details open={!sharing && items.length <= 5}>
          <summary>
            See exactly what {sharing ? "is" : "will be"} shared ({items.length})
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
      <p className="hint">
        Never shared: your name, dates, notes, emails or your recruiter&apos;s name. If you are the
        only candidate for a company, its average is your waiting time.
      </p>
      {sharing ? (
        <button className="subtle-link" disabled={busy} onClick={() => change("disable")}>
          Stop sharing and remove mine
        </button>
      ) : (
        <button className="button primary" disabled={busy} onClick={() => change("enable")}>
          Agree and share
        </button>
      )}
    </section>
  );
}
