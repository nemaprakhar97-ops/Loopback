import { useState } from "react";
import { Mic, Star } from "lucide-react";
import { MANNERS, type Interview, type Interviewer } from "@/lib/types";
import { blankInterviewer, hasInterviewer, recordAnswer } from "@/lib/nudge";
import { RoundSummary } from "./rounds";
import ProfileFinder from "./profile-finder";
import { dateAt } from "./data";

export type NudgeChanges = NonNullable<ReturnType<typeof recordAnswer>>;

/** Body of the pop-up that asks about one tracked interview when the tracker opens. */
export default function InterviewNudge({
  process,
  last,
  save,
  onReview,
  onNext,
  onVoice,
  onLater,
  onNever,
}: {
  process: Interview;
  /** No more interviews are waiting after this one. */
  last: boolean;
  /** Saves privately. Rejects when it could not be saved. */
  save: (changes: NudgeChanges) => Promise<Interview>;
  onReview: (process: Interview, story: string) => void;
  onNext: () => void;
  onVoice: () => void;
  onLater: () => void;
  onNever: () => void;
}) {
  const [people, setPeople] = useState<Interviewer[]>([blankInterviewer()]);
  const [story, setStory] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const recorded = hasInterviewer(process);
  const changes = recordAnswer(process, people, story, dateAt());
  const edit = (i: number, v: Partial<Interviewer>) =>
    setPeople((now) => now.map((m, j) => (i === j ? { ...m, ...v } : m)));

  async function finish(review: boolean) {
    setBusy(true);
    setError("");
    try {
      const saved = changes ? await save(changes) : process;
      if (review) onReview(saved, story.trim());
      else onNext();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <form
      className="nudge"
      onSubmit={(e) => {
        e.preventDefault();
        void finish(true);
      }}
    >
      {recorded ? (
        <>
          <p>
            You saved who interviewed you. Share a review so the next candidate knows what to
            expect.
          </p>
          <RoundSummary privateView rounds={process.rounds || []} />
        </>
      ) : (
        <>
          {people.map((m, i) => (
            <fieldset key={i} className="nudge-person">
              <legend>{i ? "Who else?" : "Who interviewed you?"}</legend>
              <input
                className="input"
                aria-label={"Interviewer " + (i + 1) + " name"}
                placeholder="Name, if you remember it"
                maxLength={100}
                value={m.name}
                onChange={(e) => edit(i, { name: e.target.value })}
              />
              <ProfileFinder
                name={m.name}
                company={process.company}
                as="interviewer"
                url={m.linkedinUrl || ""}
                onChange={(linkedinUrl) => edit(i, { linkedinUrl })}
              />
              <div className="nudge-stars" role="radiogroup" aria-label="Rate this interviewer">
                {[1, 2, 3, 4, 5].map((n) => (
                  <label key={n} className={n <= m.rating ? "on" : ""}>
                    <input
                      type="radio"
                      name={"nudge-stars-" + i}
                      aria-label={n + " out of 5"}
                      checked={m.rating === n}
                      onChange={() => edit(i, { rating: n })}
                    />
                    <Star size={28} fill={n <= m.rating ? "currentColor" : "none"} />
                  </label>
                ))}
              </div>
              <div className="nudge-chips" role="group" aria-label="How did they treat you?">
                {MANNERS.slice(1).map((c) => (
                  <button
                    type="button"
                    key={c}
                    aria-pressed={m.conduct === c}
                    onClick={() => edit(i, { conduct: m.conduct === c ? MANNERS[0] : c })}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </fieldset>
          ))}
          {people.length < 12 && (
            <button
              type="button"
              className="subtle-link"
              onClick={() => setPeople([...people, blankInterviewer()])}
            >
              + Someone else was there too
            </button>
          )}
          <label className="form-field">
            <span className="field-label">What happened?</span>
            <textarea
              className="textarea"
              rows={3}
              maxLength={2000}
              placeholder="What they asked, how it felt, what they promised"
              value={story}
              onChange={(e) => setStory(e.target.value)}
            />
          </label>
          <button type="button" className="button ghost" disabled={busy} onClick={onVoice}>
            <Mic size={16} /> Say it instead of typing
          </button>
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="nudge-main">
        <button className="button primary" disabled={busy}>
          {changes ? "Save and write review" : "Write a review"}
        </button>
        {changes ? (
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={() => finish(false)}
          >
            Only save privately
          </button>
        ) : (
          <button type="button" className="button secondary" disabled={busy} onClick={onNext}>
            {last ? "Not now" : "Skip to the next one"}
          </button>
        )}
      </div>
      <div className="nudge-stop">
        {!recorded && (
          <button type="button" className="subtle-link" disabled={busy} onClick={onLater}>
            It hasn&apos;t happened yet
          </button>
        )}
        <button type="button" className="subtle-link" disabled={busy} onClick={onNever}>
          Don&apos;t ask about this one
        </button>
      </div>
      <p className="nudge-privacy">
        Answers stay in your private tracker. You see a preview before anything is shared.
      </p>
    </form>
  );
}
