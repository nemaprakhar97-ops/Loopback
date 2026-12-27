import type { ReactNode } from "react";
import { BALANCE, MANNERS, type Answer, type Interviewer, type Round } from "@/lib/types";
import {
  CLOSURE,
  FEEDBACK,
  HR_QUESTIONS,
  PERSON_QUESTIONS,
  hrScore,
  personScore,
  type HrAnswers,
} from "@/lib/ratings";

const Pick = ({
  label,
  value,
  onChange,
  required,
  children,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  required?: boolean;
  children: ReactNode;
}) => (
  <label>
    {label}
    <select
      className="input"
      required={required}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {children}
    </select>
  </label>
);
const YesNoOptions = () => (
  <>
    <option value="">Not sure</option>
    <option>Yes</option>
    <option>No</option>
  </>
);
/** The overall rating follows the answers until the candidate picks one. */
function Overall({
  value,
  suggested,
  onChange,
  required,
}: {
  value: number;
  suggested: number;
  onChange: (n: number) => void;
  required?: boolean;
}) {
  return (
    <Pick
      label="Overall rating (5 is best)"
      required={required && !suggested}
      value={value || ""}
      onChange={(v) => onChange(+v)}
    >
      <option value="">{suggested ? `${suggested} · from your answers` : "Choose"}</option>
      {[1, 2, 3, 4, 5].map((n) => (
        <option key={n}>{n}</option>
      ))}
    </Pick>
  );
}

export type HrDraft = HrAnswers & { rating: number };

/** Questions about the recruiter or HR contact. */
export function HrRatings({
  value,
  onChange,
}: {
  value: HrDraft;
  onChange: (changes: Partial<HrDraft>) => void;
}) {
  return (
    <div className="form-grid">
      {HR_QUESTIONS.map((q) => (
        <Pick
          key={q.id}
          label={q.ask}
          value={value[q.id] || ""}
          onChange={(v) => onChange({ [q.id]: v as Answer })}
        >
          <YesNoOptions />
        </Pick>
      ))}
      <Pick
        label="Did they promise an update by a date?"
        required
        value={value.promised || ""}
        onChange={(promised) =>
          onChange({ promised, onTime: promised === "no" ? "not-applicable" : "" })
        }
      >
        <option value="">Choose</option>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </Pick>
      {value.promised !== "no" && (
        <Pick
          label="Did it come on time?"
          required
          value={value.onTime || ""}
          onChange={(onTime) => onChange({ onTime })}
        >
          <option value="">Choose</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
          <option value="not-applicable">Not due yet</option>
        </Pick>
      )}
      <Pick
        label="Did they tell you the final decision?"
        required
        value={value.closure || ""}
        onChange={(closure) => onChange({ closure })}
      >
        {CLOSURE.map((c) => (
          <option key={c} value={c}>
            {c === "ongoing" ? "Still in progress" : c === "yes" ? "Yes" : "No, they went silent"}
          </option>
        ))}
      </Pick>
      <Pick
        label="Feedback you received"
        required
        value={value.feedback || ""}
        onChange={(feedback) => onChange({ feedback })}
      >
        {FEEDBACK.map((f) => (
          <option key={f}>{f}</option>
        ))}
      </Pick>
      <Overall
        required
        value={value.rating}
        suggested={hrScore(value)}
        onChange={(rating) => onChange({ rating })}
      />
    </div>
  );
}

/** Questions about each interviewer, round by round. */
export function InterviewerRatings({
  rounds,
  onChange,
}: {
  rounds: Round[];
  onChange: (rounds: Round[]) => void;
}) {
  const edit = (i: number, j: number, changes: Partial<Interviewer>) =>
    onChange(
      rounds.map((r, a) =>
        a === i
          ? { ...r, people: r.people.map((p, b) => (b === j ? { ...p, ...changes } : p)) }
          : r,
      ),
    );
  return (
    <>
      {rounds.flatMap((r, i) =>
        r.people.map((p, j) => (
          <fieldset className="round8" key={`${i}.${j}`}>
            <legend>
              {p.name || "Interviewer"} · {r.kind}
            </legend>
            <div className="form-grid">
              {PERSON_QUESTIONS.map((q) => (
                <Pick
                  key={q.id}
                  label={q.ask}
                  value={p[q.id] || ""}
                  onChange={(v) => edit(i, j, { [q.id]: v as Answer })}
                >
                  <YesNoOptions />
                </Pick>
              ))}
              <Pick
                label="How did they treat you?"
                value={p.conduct}
                onChange={(conduct) => edit(i, j, { conduct })}
              >
                {MANNERS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </Pick>
              <Pick
                label="Working hours and time off"
                value={p.balance}
                onChange={(balance) => edit(i, j, { balance })}
              >
                {BALANCE.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </Pick>
              <Overall
                value={p.rating}
                suggested={personScore(p)}
                onChange={(rating) => edit(i, j, { rating })}
              />
            </div>
          </fieldset>
        )),
      )}
    </>
  );
}
