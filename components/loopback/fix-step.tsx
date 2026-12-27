import { useState, type FormEvent } from "react";
import type { Interview, JournalEvent } from "@/lib/types";
import { STEP_KINDS, correctStep, splitStep, type StepKind } from "@/lib/corrections";

/** "Wrong? Fix it" under one timeline entry: what it really was, and for which role. */
export default function FixStep({
  process,
  event,
  save,
}: {
  process: Interview;
  event: JournalEvent;
  /** Saves the corrected entry, and adds the split-off one when there is one. */
  save: (next: Interview, added?: Omit<Interview, "id">) => Promise<boolean>;
}) {
  const known = STEP_KINDS.find((kind) => kind === event.title);
  const [kind, setKind] = useState<StepKind>(known || "Application received");
  const [other, setOther] = useState(false);
  const [role, setRole] = useState(process.role === "Role not stated" ? "" : process.role);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const canSplit = process.events.length > 1;
  async function submit(e: FormEvent) {
    e.preventDefault();
    const name = role.trim() || "Role not stated";
    const split = other ? splitStep(process, event.id, kind, name) : null;
    setBusy(true);
    const saved = split
      ? await save(split.rest, split.added)
      : await save({ ...correctStep(process, event.id, kind), role: name });
    setBusy(false);
    if (saved) setOpen(false);
  }
  if (!open)
    return (
      <button type="button" className="subtle-link fix8-open" onClick={() => setOpen(true)}>
        Wrong? Fix it
      </button>
    );
  return (
    <form className="own8-form" onSubmit={submit}>
      <label>
        This email was
        <select
          className="input"
          value={kind}
          onChange={(e) => setKind(e.target.value as StepKind)}
        >
          {STEP_KINDS.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <label>
        For the role
        <input
          className="input"
          maxLength={160}
          value={role}
          required={other}
          onChange={(e) => setRole(e.target.value)}
        />
      </label>
      {canSplit && (
        <label className="fix8-other">
          <input type="checkbox" checked={other} onChange={(e) => setOther(e.target.checked)} />
          This is a separate application at {process.company}
        </label>
      )}
      <button className="button primary" disabled={busy}>
        Save
      </button>
      <button type="button" className="button secondary" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </form>
  );
}
