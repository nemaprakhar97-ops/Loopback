import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";

// All names and companies below are synthetic.
const dir = await mkdtemp(join(tmpdir(), "nudge-"));
for (const name of ["nudge", "tracker", "types"]) {
  const source = await readFile(new URL(`./${name}.ts`, import.meta.url), "utf8");
  const out = ts
    .transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    })
    .outputText.replace(/from "\.\/([a-z-]+)"/g, 'from "./$1.js"');
  await writeFile(join(dir, `${name}.js`), out);
}
const { interviewsToReview, recordAnswer, blankInterviewer, askLater } = await import(
  join(dir, "nudge.js")
);

const TODAY = "2026-12-22";
const entry = (id, over = {}) => ({
  id,
  company: "Sample Bank",
  role: "Analyst",
  stage: "Interviewing",
  notes: "",
  events: [],
  rounds: [],
  appliedDate: "2026-12-01",
  lastContact: "",
  ...over,
});
const person = (over = {}) => ({ ...blankInterviewer(), ...over });
const round = (people, over = {}) => ({
  kind: "Technical",
  minutes: 45,
  result: "Qualified",
  feedback: "Generic",
  people,
  ...over,
});
const ids = (records, reviewed = [], memory = {}) =>
  interviewsToReview(records, reviewed, memory, TODAY).map((p) => p.id);

test("asks only about real entries where an interview happened", () => {
  assert.deepEqual(
    ids([
      entry("applied", { stage: "Applied" }),
      entry("auto-rejected", { stage: "Rejected" }),
      entry("example", { isDemo: true }),
      entry("interviewing"),
      entry("rejected-after", { stage: "Rejected", interviewed: true }),
      entry("offer", { stage: "Offer" }),
    ]).sort(),
    ["interviewing", "offer", "rejected-after"],
  );
});

test("stops asking once reviewed, silenced or postponed", () => {
  const all = [entry("a"), entry("b"), entry("c"), entry("d")];
  const memory = { b: "never", c: askLater(TODAY), d: TODAY };
  assert.equal(askLater(TODAY), "2026-12-25");
  assert.deepEqual(ids(all, ["a"], memory), ["d"]);
});

test("asks first where nobody is recorded, then the most recent", () => {
  assert.deepEqual(
    ids([
      entry("known", { rounds: [round([person({ name: "Asha" })])], lastContact: "2026-12-21" }),
      entry("old", { lastContact: "2026-12-05", createdAt: "2026-12-22T10:00:00Z" }),
      entry("new", { lastContact: "2026-12-20" }),
    ]),
    ["new", "old", "known"],
  );
});

test("an empty answer changes nothing", () => {
  assert.equal(recordAnswer(entry("a"), [person()], "  ", TODAY), null);
});

test("fills a round logged without people and keeps its details", () => {
  const known = round([person({ name: "Asha" })]);
  const next = recordAnswer(
    entry("a", { rounds: [known, round([person()])], notes: "Earlier" }),
    [person({ name: " Vikram ", rating: 4 }), person()],
    "Fair questions.",
    TODAY,
  );
  assert.equal(next.rounds.length, 2);
  assert.deepEqual(next.rounds[0], known);
  assert.equal(next.rounds[1].minutes, 45);
  assert.deepEqual(
    next.rounds[1].people.map((m) => [m.name, m.rating]),
    [["Vikram", 4]],
  );
  assert.equal(next.notes, "Earlier\n\nHow it went, 2026-12-22\nFair questions.");
});

test("adds a round when none is waiting for people, matching the outcome", () => {
  const next = recordAnswer(
    entry("a", { stage: "No reply", interviewed: true }),
    [person({ conduct: "Respectful" })],
    "",
    TODAY,
  );
  assert.equal(next.rounds.length, 1);
  assert.equal(next.rounds[0].result, "No response");
  assert.equal(next.interviewed, true);
  assert.equal(next.notes, "");
});
