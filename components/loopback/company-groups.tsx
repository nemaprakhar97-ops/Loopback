import type { ReactNode } from "react";
import { averageFirstReply, groupRecords, type Step, type Track } from "@/lib/groups";
import type { Interview } from "@/lib/types";
import { prettyDate } from "./data";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Short label for a timeline step: "Applied", "Rejected", "Interview". */
function shortTitle(title: string) {
  return (
    {
      "Application received": "Applied",
      "Interview invitation": "Interview",
      "Assessment or assignment": "Assessment",
      "Interview rescheduled": "Rescheduled",
      "Application under review": "Under review",
      "Recruiter reached out": "Recruiter contact",
      Rejection: "Rejected",
    }[title] ?? title
  );
}
/** Rejections say who sent them: an automatic one is usually an ATS screen. */
function stepLabel(step: Step) {
  const short = shortTitle(step.title);
  if (short !== "Rejected") return short;
  return step.from === "automated"
    ? "Auto-rejected (ATS)"
    : step.from === "person"
      ? "Rejected by a person"
      : short;
}
function tone(title: string) {
  if (/reject|no reply|withdr/i.test(title)) return "bad";
  if (/hold|resched/i.test(title)) return "wait";
  if (/offer/i.test(title)) return "good";
  if (/applied|application/i.test(title)) return "start";
  return "mid";
}

/** One application as a scale: each step, who sent it, and the days in between. */
function Scale({ steps }: { steps: Step[] }) {
  if (!steps.length) return <p className="scale-empty">No dates recorded yet.</p>;
  return (
    <ol className="scale">
      {steps.map((step, i) => (
        <li key={i} className={"scale-step tone-" + tone(step.title)}>
          {step.gap !== null && (
            <span className="scale-gap" aria-label={plural(step.gap, "day") + " later"}>
              {plural(step.gap, "day")}
            </span>
          )}
          <span className="scale-dot" aria-hidden />
          <span className="scale-label">
            <b>{stepLabel(step)}</b>
            <span>{prettyDate(step.date)}</span>
            {step.from && (
              <span className={"from-tag " + (step.from === "automated" ? "auto" : step.from)}>
                {step.from === "automated" ? "Automated" : step.from === "you" ? "You" : "Person"}
              </span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

function replyText(track: Track) {
  const reply = track.firstReply;
  if (!reply) return "No reply yet";
  const after = `after ${plural(reply.days, "day")}`;
  const what = reply.title.toLowerCase();
  if (reply.from === "person") return `First reply: ${what} from a person ${after}`;
  const human = track.firstPersonReply;
  return (
    (reply.from === "automated"
      ? `First reply: automated ${what} ${after}`
      : `First reply: ${what} ${after}`) +
    (human ? ` · first reply from a person: ${plural(human.days, "day")}` : "")
  );
}

/**
 * The tracker grouped by company or by HR agency. Each group lists its roles, the HR
 * contacts, and a day-by-day scale for every application.
 */
export default function CompanyGroups({
  records,
  by,
  open,
  badge,
}: {
  records: Interview[];
  by: "company" | "agency";
  open: (process: Interview) => void;
  badge: (process: Interview) => ReactNode;
}) {
  const groups = groupRecords(records, by);
  return (
    <div className="company-groups">
      {groups.map((group) => {
        const average = averageFirstReply(group.tracks);
        const human = averageFirstReply(group.tracks, true);
        const { automated, person, unknown } = group.rejections;
        return (
          <section key={group.key} className="company-group" aria-label={group.name}>
            <header className="company-group-head">
              <h3>{group.name}</h3>
              <p className="company-group-facts">
                <span>
                  {plural(group.tracks.length, "application")}
                  {group.open ? ` · ${group.open} open` : ""}
                </span>
                {group.people.length > 0 && (
                  <span>
                    {group.people.length === 1 ? "HR" : "HRs"}: {group.people.join(", ")}
                  </span>
                )}
                {group.others.length > 0 && (
                  <span>
                    {by === "company" ? "Via " : "For "}
                    {group.others.join(", ")}
                  </span>
                )}
                {automated + person + unknown > 0 && (
                  <span>
                    Rejected:{" "}
                    {[
                      person && `${person} by a person`,
                      automated && `${automated} automatically (ATS)`,
                      unknown && `${unknown} not marked`,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                )}
                {human && (
                  <span className="company-group-human">
                    A person replied in {plural(human.days, "day")} on average
                    {human.count < group.tracks.length
                      ? ` (${human.count} of ${group.tracks.length})`
                      : ""}
                  </span>
                )}
                {average && (!human || average.days !== human.days) && (
                  <span>
                    First reply of any kind in {plural(average.days, "day")} on average
                    {average.count < group.tracks.length
                      ? ` (${average.count} of ${group.tracks.length} replied)`
                      : ""}
                  </span>
                )}
              </p>
            </header>
            <ul className="company-group-list">
              {group.tracks.map((track) => (
                <li key={track.process.id} className="company-track">
                  <div className="company-track-top">
                    <button className="company-track-role" onClick={() => open(track.process)}>
                      {by === "agency" && <b>{track.process.company} · </b>}
                      {track.process.role || "Role not stated"}
                    </button>
                    {badge(track.process)}
                  </div>
                  <p className="company-track-reply">
                    {replyText(track)}
                    {by === "company" && track.process.coordinator
                      ? ` · ${track.process.coordinator}`
                      : ""}
                  </p>
                  <Scale steps={track.steps} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export { Scale };
