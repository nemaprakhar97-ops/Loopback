import {
  KINDS,
  QUALITY,
  RESULTS,
  BALANCE,
  MANNERS,
  STAGES,
  stageForOutcome,
  CHANNELS,
  estimate,
  type Interview,
  type Round,
  type Interviewer,
  type Answer,
} from "@/lib/types";
import { PERSON_QUESTIONS } from "@/lib/ratings";
const person = (): Interviewer => ({
  name: "",
  rating: 0,
  conduct: MANNERS[0],
  balance: BALANCE[0],
});
export const blankRound = (): Round => ({
  kind: "Interview",
  minutes: 0,
  people: [person()],
  feedback: QUALITY[0],
  result: RESULTS[0],
});
const scores = [
  "Unrated",
  "1 · Poor",
  "2 · Below average",
  "3 · Mixed",
  "4 · Good",
  "5 · Excellent",
];
function Rating({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
}) {
  return (
    <label>
      {label}
      <select className="input" value={value} onChange={(e) => onChange(+e.target.value)}>
        {scores.map((s, i) => (
          <option value={i} key={s}>
            {s}
          </option>
        ))}
      </select>
    </label>
  );
}
function pick(label: string, list: readonly string[], value: string, change: (s: string) => void) {
  return (
    <label key={label}>
      {label}
      <select className="input" value={value} onChange={(e) => change(e.target.value)}>
        {list.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
    </label>
  );
}
export function RoundSummary({
  rounds,
  privateView = false,
}: {
  rounds: Round[];
  privateView?: boolean;
}) {
  return (
    <div className="roundRecap">
      {rounds.map((r, i) => (
        <section key={i}>
          <b>
            Round {i + 1} · {r.kind}
          </b>{" "}
          · {r.result}
          {privateView && r.minutes > 0 && " · ~" + r.minutes + " min"}
          <div>Feedback · {r.feedback}</div>
          {r.people.map((p, j) => (
            <p key={j}>
              <strong>{p.name || "Interviewer " + (j + 1)}</strong> · {scores[p.rating]} · Conduct —{" "}
              {p.conduct} · Work-life balance — {p.balance}
              {PERSON_QUESTIONS.filter((q) => p[q.id]).map((q) => ` · ${q.label} — ${p[q.id]}`)}
              {privateView && p.linkedinUrl && (
                <>
                  {" · "}
                  <a className="subtle-link" target="_blank" rel="noreferrer" href={p.linkedinUrl}>
                    LinkedIn
                  </a>
                </>
              )}
            </p>
          ))}
        </section>
      ))}
    </div>
  );
}
export default function Entry({ p, set }: { p: Interview; set: (p: Interview) => void }) {
  const update = (v: Partial<Interview>) => set({ ...p, ...v });
  const rows = p.rounds || [],
    quick = !!p.quick;
  const row = (i: number, v: Partial<Round>) =>
    update({ rounds: rows.map((r, j) => (i === j ? { ...r, ...v } : r)) });
  const member = (i: number, j: number, v: Partial<Interviewer>) =>
    row(i, { people: rows[i].people.map((m, k) => (k === j ? { ...m, ...v } : m)) });
  function field(
    k:
      | "company"
      | "role"
      | "coordinator"
      | "agency"
      | "appliedDate"
      | "lastContact"
      | "nextUpdate"
      | "linkedinUrl"
      | "source",
    label: string,
    type = "text",
  ) {
    return (
      <label>
        {label}
        <input
          className="input"
          type={type}
          required={k === "company" || k === "role"}
          value={p[k] || ""}
          list={k === "source" ? "sources" : undefined}
          onChange={(e) => update({ [k]: e.target.value })}
        />
      </label>
    );
  }
  const number = (label: string, value: number, max: number, change: (n: number) => void) => (
    <label>
      {label}
      <input
        type="number"
        min="0"
        max={max}
        className="input"
        value={value || ""}
        placeholder="Approx."
        onChange={(e) => change(+e.target.value)}
      />
    </label>
  );
  return (
    <div className="roundEntry">
      <div className="seg8">
        {[true, false].map((q) => (
          <button
            type="button"
            key={String(q)}
            aria-pressed={quick === q}
            onClick={() =>
              update({ quick: q, ...(!q && !rows.length ? { rounds: [blankRound()] } : {}) })
            }
          >
            {q ? "Quick entry" : "All rounds"}
          </button>
        ))}
      </div>
      <p>
        {quick
          ? "Log a past process in one go. Switch to All rounds to rate each person."
          : "One application, as many rounds as you need. Add panel members within a round."}
      </p>
      <div className="form-grid">
        {field("company", "Company *")}
        {field("role", "Role *")}
        {field("coordinator", "Recruiter / HR name")}
        {field("agency", "HR agency, if any")}
        <Rating
          label="HR communication"
          value={p.hrRating || 0}
          onChange={(hrRating) => update({ hrRating })}
        />
        {pick("Overall outcome", ["Choose", ...RESULTS], p.result || "Choose", (v) =>
          update({
            result: v === "Choose" ? "" : v,
            stage: stageForOutcome(v, p.stage),
          }),
        )}
        {pick("Feedback from HR", QUALITY, p.quality || QUALITY[0], (quality) =>
          update({ quality }),
        )}
        {field("source", "Application source")}
        {field("appliedDate", "Applied on (optional)", "date")}
        {number("Process length in days", p.elapsedDays || 0, 3650, (elapsedDays) =>
          update({ elapsedDays }),
        )}
        {number(
          quick
            ? "Approx. effort in minutes (excluding timed rounds)"
            : "Extra minutes for prep, travel or tasks",
          p.extraMinutes || 0,
          60000,
          (extraMinutes) => update({ extraMinutes }),
        )}
        {quick && (
          <label>
            Rounds completed
            <select
              className="input"
              value={rows.length}
              onChange={(e) => {
                const n = +e.target.value;
                if (
                  n < rows.length &&
                  !confirm("Remove the last " + (rows.length - n) + " round(s) and their ratings?")
                )
                  return;
                update({ rounds: Array.from({ length: n }, (_, i) => rows[i] || blankRound()) });
              }}
            >
              {Array.from({ length: 31 }, (_, i) => (
                <option key={i}>{i}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <details open={!quick}>
        <summary>Stage, contact and follow-up dates</summary>
        <div className="form-grid">
          {pick("Tracker stage", STAGES, p.stage, (v) =>
            update({ stage: v as Interview["stage"], result: "" }),
          )}
          {pick("Communication channel", CHANNELS, p.channel, (v) =>
            update({ channel: v as Interview["channel"] }),
          )}
          {field("linkedinUrl", "Recruiter LinkedIn URL")}
          {field("lastContact", "Last contact", "date")}
          {field("nextUpdate", "Next update", "date")}
        </div>
      </details>
      {!quick &&
        rows.map((r, i) => (
          <fieldset className="round8" key={i}>
            <legend>Round {i + 1}</legend>
            <div className="form-grid">
              {pick("Round type", KINDS, r.kind, (kind) => row(i, { kind }))}
              {number("Duration in minutes", r.minutes, 10080, (minutes) => row(i, { minutes }))}
              {pick("Round result", RESULTS, r.result, (result) => row(i, { result }))}
              {pick("Round feedback", QUALITY, r.feedback, (feedback) => row(i, { feedback }))}
            </div>
            {r.people.map((m, j) => (
              <div className="member8" key={j}>
                <div className="form-grid">
                  <label>
                    Interviewer {j + 1}
                    <input
                      className="input"
                      value={m.name}
                      maxLength={100}
                      placeholder="Name or leave blank"
                      onChange={(e) => member(i, j, { name: e.target.value })}
                    />
                  </label>
                  <label>
                    Interviewer LinkedIn URL (private)
                    <input
                      className="input"
                      value={m.linkedinUrl || ""}
                      onChange={(e) => member(i, j, { linkedinUrl: e.target.value })}
                    />
                  </label>
                  <Rating
                    label="Interviewer rating"
                    value={m.rating}
                    onChange={(rating) => member(i, j, { rating })}
                  />
                  {PERSON_QUESTIONS.map((q) =>
                    pick(q.ask, ["Not sure", "Yes", "No"], m[q.id] || "Not sure", (v) =>
                      member(i, j, { [q.id]: v === "Not sure" ? "" : (v as Answer) }),
                    ),
                  )}
                  {pick("How did they interact?", MANNERS, m.conduct, (conduct) =>
                    member(i, j, { conduct }),
                  )}
                  {pick("What did they say about hours?", BALANCE, m.balance, (balance) =>
                    member(i, j, { balance }),
                  )}
                </div>
                {r.people.length > 1 && (
                  <button
                    type="button"
                    className="subtle-link"
                    onClick={() => row(i, { people: r.people.filter((_, k) => j !== k) })}
                  >
                    Remove interviewer {j + 1}
                  </button>
                )}
              </div>
            ))}
            <div className="actions">
              {r.people.length < 12 && (
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => row(i, { people: [...r.people, person()] })}
                >
                  + Panel member
                </button>
              )}
              <button
                type="button"
                className="subtle-link"
                onClick={() => {
                  if (confirm("Remove this round and its ratings?"))
                    update({ rounds: rows.filter((_, k) => i !== k) });
                }}
              >
                Remove round
              </button>
            </div>
          </fieldset>
        ))}
      {!quick && rows.length < 30 && (
        <button
          type="button"
          className="button secondary"
          onClick={() => update({ rounds: [...rows, blankRound()] })}
        >
          + Add round
        </button>
      )}
      {quick && rows.some((r) => r.minutes > 0) && (
        <p>Timed rounds retained · {estimate(p) - (p.extraMinutes || 0)} min</p>
      )}
      <div className="sum8">
        {rows.length} rounds · ~{Math.floor(estimate(p) / 60)}h {estimate(p) % 60}m entered
        {p.elapsedDays ? " · " + p.elapsedDays + " days elapsed" : ""}
      </div>
      <p>
        Include each activity once. Separate time logs are added in Analytics. Your entry stays
        private. If you rate the process, others see only the ratings, never your notes.
      </p>
      <details>
        <summary>Optional private notes</summary>
        <textarea
          className="textarea"
          value={p.notes}
          onChange={(e) => update({ notes: e.target.value })}
        />
      </details>
    </div>
  );
}
