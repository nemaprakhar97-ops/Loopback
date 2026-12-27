import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

// All data is synthetic.
const load = async (name) => {
  const source = ts.transpileModule(
    await readFile(new URL(`./${name}.ts`, import.meta.url), "utf8"),
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } },
  ).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
};
const { correctStep, splitStep } = await load("corrections");

// Two confirmations for different roles, both misread as interviews and merged.
const merged = {
  id: "p1",
  company: "Example AI",
  role: "Role not stated",
  stage: "Interviewing",
  interviewed: true,
  appliedDate: "",
  lastContact: "2026-12-22",
  notes: "private note",
  rounds: [],
  events: [
    { id: "e1", date: "2026-10-28", title: "Interview invitation", detail: "Imported." },
    { id: "e2", date: "2026-12-18", title: "Marked as no reply", detail: "" },
    {
      id: "e3",
      date: "2026-12-22",
      title: "Interview invitation",
      detail: "Imported from an email (Ashby). 55 days after applying.",
      from: "automated",
    },
  ],
};

test("correcting the last wrong step corrects the status", () => {
  const one = correctStep(merged, "e1", "Application received");
  assert.equal(one.stage, "Interviewing", "the other step still says interview");
  assert.equal(one.appliedDate, "2026-10-28");
  const both = correctStep(one, "e3", "Application received");
  assert.equal(both.stage, "No reply");
  assert.equal(both.interviewed, false);
  assert.equal(both.lastContact, "");
});

test("one entry becomes two applications, and private notes stay with the first", () => {
  const fixed = correctStep(merged, "e1", "Application received");
  const { rest, added } = splitStep(fixed, "e3", "Application received", "Deployment Analyst");
  assert.deepEqual(
    rest.events.map((e) => e.id),
    ["e1", "e2"],
  );
  assert.equal(rest.stage, "No reply");
  assert.equal(rest.appliedDate, "2026-10-28");
  assert.equal(rest.notes, "private note");
  assert.equal(added.role, "Deployment Analyst");
  assert.equal(added.stage, "Applied");
  assert.equal(added.appliedDate, "2026-12-22");
  assert.equal(added.interviewed, false);
  assert.equal(added.notes, "");
  assert.equal(added.events[0].detail, "Imported from an email (Ashby).");
  assert.equal("id" in added, false);
});

test("moving the first application takes its date with it", () => {
  const base = {
    ...merged,
    stage: "Applied",
    appliedDate: "2026-10-20",
    events: [
      { id: "a", date: "2026-10-20", title: "Application received", detail: "" },
      { id: "b", date: "2026-12-14", title: "Application received", detail: "" },
      { id: "c", date: "2026-12-16", title: "Application received", detail: "" },
    ],
  };
  const rejected = correctStep(base, "c", "Rejection");
  assert.equal(rejected.stage, "Rejected");
  assert.equal(rejected.result, "Rejected");
  const { rest, added } = splitStep(rejected, "a", "Application received", "Strategy Associate");
  assert.equal(rest.appliedDate, "2026-12-14");
  assert.equal(rest.stage, "Rejected");
  assert.equal(added.appliedDate, "2026-10-20");
  assert.equal(added.stage, "Applied");
});

test("an entry with a single step can't be split", () => {
  const single = { ...merged, events: [merged.events[0]] };
  assert.equal(splitStep(single, "e1", "Application received", "Other"), null);
});
