import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";

// Transpile the module and its local imports into a temporary folder. All data is synthetic.
const dir = await mkdtemp(join(tmpdir(), "contacts-"));
for (const name of ["contacts", "groups", "email-import", "types", "tracker"]) {
  const source = await readFile(new URL(`./${name}.ts`, import.meta.url), "utf8");
  const out = ts
    .transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    })
    .outputText.replace(/from "\.\/([a-z-]+)"/g, 'from "./$1.js"');
  await writeFile(join(dir, `${name}.js`), out);
}
const { ownContacts } = await import(join(dir, "contacts.js"));

const event = (date, title, detail = "", from = "person") => ({
  id: date + title,
  date,
  title,
  detail,
  from,
});
const round = (kind, feedback, ...names) => ({
  kind,
  feedback,
  result: "Qualified",
  minutes: 0,
  people: names.map((name) => ({
    name,
    rating: 0,
    conduct: "Not recorded",
    balance: "Not discussed",
  })),
});
const entry = (extra) => ({
  id: "one",
  company: "Sample Pay",
  role: "Product manager",
  stage: "Applied",
  quality: "Not recorded",
  coordinator: "",
  agency: "",
  linkedinUrl: "",
  lastContact: "",
  notes: "",
  events: [],
  rounds: [],
  ...extra,
});

test("an HR contact shows the company, last contact and what happened", () => {
  const [c, ...rest] = ownContacts(
    [entry({ coordinator: "Test Recruiter", stage: "No reply", lastContact: "2026-09-01" })],
    "hr",
  );
  assert.equal(rest.length, 0);
  assert.deepEqual(
    [c.name, c.company, c.date, c.dateLabel, c.facts],
    [
      "Test Recruiter",
      "Sample Pay",
      "2026-09-01",
      "Last contact",
      ["HR contact", "Stopped replying"],
    ],
  );
});

test("a rejection without feedback says so, and private notes never appear", () => {
  const list = ownContacts(
    [
      entry({
        coordinator: "Test Recruiter",
        stage: "Rejected",
        quality: "Not provided",
        notes: "secret remark",
      }),
    ],
    "hr",
  );
  assert.deepEqual(list[0].facts, ["HR contact", "Application rejected", "No feedback given"]);
  assert.ok(!JSON.stringify(list).includes("secret remark"));
});

test("agencies carry their recruiter, and entries without one are left out", () => {
  const list = ownContacts(
    [entry({ agency: "Sample Search", coordinator: "Agency Person" }), entry({ id: "two" })],
    "agency",
  );
  assert.deepEqual(
    list.map((c) => [c.name, c.via, c.date, c.dateLabel]),
    [["Sample Search", "Agency Person", "", ""]],
  );
});

test("interviewers use the interview that names them, and never a guessed date", () => {
  const list = ownContacts(
    [
      entry({
        coordinator: "Test Recruiter",
        lastContact: "2026-09-09",
        events: [
          event("2026-09-02", "Interview", "With Asha Example, on video."),
          event("2026-09-05", "Interview", "Interview held."),
        ],
        rounds: [
          round("HR screening", "Not recorded", "Test Recruiter"),
          round("Case study", "Not provided", "Asha Example"),
          round("Interview", "Not recorded", "Ravi Example"),
        ],
      }),
    ],
    "interviewer",
  );
  assert.deepEqual(
    list.map((c) => [c.name, c.date, c.dateLabel, c.facts]),
    [
      ["Ravi Example", "2026-09-09", "Last contact", ["Interviewer"]],
      ["Asha Example", "2026-09-02", "Interview", ["Case study round", "No feedback given"]],
    ],
  );
});

test("automated emails are not contact, and examples are left out", () => {
  const list = ownContacts(
    [
      entry({
        coordinator: "Test Recruiter",
        events: [
          event("2026-09-20", "Rejection", "", "automated"),
          event("2026-09-03", "Interview"),
        ],
      }),
      entry({ id: "demo", coordinator: "Example Person", isDemo: true }),
    ],
    "hr",
  );
  assert.deepEqual(
    list.map((c) => c.date),
    ["2026-09-03"],
  );
});
