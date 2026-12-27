import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";

// Transpile the module and its local imports into a temporary folder. All data is synthetic.
const dir = await mkdtemp(join(tmpdir(), "response-times-"));
for (const name of ["response-times", "groups", "email-import", "types", "tracker"]) {
  const source = await readFile(new URL(`./${name}.ts`, import.meta.url), "utf8");
  const out = ts
    .transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    })
    .outputText.replace(/from "\.\/([a-z-]+)"/g, 'from "./$1.js"');
  await writeFile(join(dir, `${name}.js`), out);
}
const {
  responseTimeFor,
  unmeasuredRejection,
  ownWaits,
  fixRejection,
  companyResponses,
  waitText,
  averageText,
} = await import(join(dir, "response-times.js"));

const entry = (events, extra = {}) => ({
  id: "synthetic-1",
  company: "Sample Pay",
  role: "Product manager",
  stage: "Rejected",
  appliedDate: "2026-09-01",
  events: events.map(([date, title, from], i) => ({ id: "e" + i, date, title, from, detail: "" })),
  ...extra,
});
const applied = ["2026-09-01", "Application received", "automated"];
const days = (p) => {
  const t = responseTimeFor(p);
  return t && [t.atsDays, t.personDays];
};

const { trackFor } = await import(join(dir, "groups.js"));

test("automatic rejections and replies from a person are measured separately", () => {
  assert.deepEqual(days(entry([applied, ["2026-10-31", "Rejection", "automated"]])), [60, null]);
  assert.deepEqual(days(entry([applied, ["2026-09-11", "Rejection", "person"]])), [null, 10]);
  assert.deepEqual(
    days(entry([["2026-10-31", "Rejection", "automated"]])),
    [60, null],
    "the application date is enough without a confirmation email",
  );
});

test("an automatic rejection after a person replied or interviewed is not an ATS screen", () => {
  const events = [
    applied,
    ["2026-09-05", "Interview invitation", "person"],
    ["2026-10-31", "Rejection", "automated"],
  ];
  assert.deepEqual(days(entry(events)), [null, 4]);
  assert.equal(
    days(entry([applied, ["2026-10-31", "Rejection", "automated"]], { interviewed: true })),
    null,
  );
});

test("nothing is guessed when the date, the sender or the company is missing", () => {
  const unknownSender = entry([applied, ["2026-10-31", "Rejection"]]);
  const noDate = entry([["2026-10-31", "Rejection", "automated"]], { appliedDate: "" });
  for (const p of [unknownSender, noDate]) {
    assert.equal(responseTimeFor(p), null);
    assert.equal(unmeasuredRejection(p), true);
  }
  const auto = [applied, ["2026-10-31", "Rejection", "automated"]];
  assert.equal(responseTimeFor(entry(auto, { company: "Unknown company" })), null);
  assert.equal(responseTimeFor(entry(auto, { isDemo: true })), null);
  assert.equal(responseTimeFor(entry(auto, { appliedDate: "2020-01-01" })), null);
  assert.equal(unmeasuredRejection(entry([applied], { stage: "Applied" })), false);
});

const row = (owner, atsDays, personDays = null, extra = {}) => ({
  owner,
  company: "Sample Pay",
  role: "Product manager",
  atsDays,
  personDays,
  ...extra,
});

test("2 months and 3 months average to 2.5 months", () => {
  const [one] = companyResponses([row("a", 61)]);
  assert.equal(averageText(one.ats), "About 2 months");
  const [two] = companyResponses([row("a", 61), row("b", 91)]);
  assert.equal(averageText(two.ats), "2.5 months");
  assert.equal(two.ats.candidates, 2);
});

test("each candidate counts once, and spellings of a company and role are joined", () => {
  const [company, ...rest] = companyResponses([
    row("a", 10),
    row("a", 20, null, { role: "product  Manager", company: "Sample Pay Ltd" }),
    row("a", 30, null, { role: "Analyst" }),
    row("b", 60, 5, { role: "" }),
  ]);
  assert.equal(rest.length, 0);
  assert.equal(company.company, "Sample Pay");
  assert.deepEqual(company.ats, { days: 40, candidates: 2 }, "(20 + 60) / 2, not 30");
  assert.deepEqual(company.person, { days: 7, candidates: 1 });
  assert.deepEqual(
    company.roles.map((r) => [r.role, r.ats.days]),
    [
      ["Analyst", 35],
      ["Product manager", 21],
    ],
  );
});

test("waits read as days, then half months", () => {
  assert.deepEqual([0, 1, 12, 44, 45, 76].map(waitText), [
    "Same day",
    "1 day",
    "12 days",
    "44 days",
    "1.5 months",
    "2.5 months",
  ]);
});

test("a single candidate's wait is only published rounded", () => {
  const text = (days) => averageText(companyResponses([row("a", days)])[0].ats);
  assert.deepEqual([0, 3, 8, 42, 43, 60, 91].map(text), [
    "Within 1 week",
    "Within 1 week",
    "Within 2 weeks",
    "Within 6 weeks",
    "About 1.5 months",
    "About 2 months",
    "About 3 months",
  ]);
  // Several applications by one person are still one candidate.
  assert.equal(companyResponses([row("a", 10), row("a", 11)])[0].ats.days, 14);
});

test("the private list puts entries to fix first and shows who has not answered", () => {
  const waiting = entry([applied], { id: "w", stage: "Applied" });
  const measured = entry([applied, ["2026-09-11", "Rejection", "person"]], { id: "m" });
  const broken = entry([["2026-10-31", "Rejection"]], { id: "b", appliedDate: "" });
  const list = ownWaits([waiting, measured, broken], "2026-10-01");
  assert.deepEqual(
    list.map((w) => [w.process.id, w.waiting]),
    [
      ["b", null],
      ["m", null],
      ["w", 30],
    ],
  );
  assert.deepEqual(list[0].fix, { appliedDate: true, sender: true, rejectedDate: false });
});

test("a rejection can be completed, or marked as never having been one", () => {
  const broken = entry([["2026-10-31", "Rejection"]], { appliedDate: "", result: "Rejected" });
  const fixed = fixRejection(broken, {
    sender: "automated",
    appliedDate: "2026-10-01",
    rejectedDate: "",
  });
  assert.deepEqual(days(fixed), [30, null]);
  const undone = fixRejection(broken, { sender: "none", appliedDate: "", rejectedDate: "" });
  assert.equal(undone.stage, "Applied");
  assert.equal(undone.appliedDate, "2026-10-31");
  assert.equal(unmeasuredRejection(undone), false);
  assert.equal(responseTimeFor(undone), null);
  const noEvent = fixRejection(entry([]), {
    sender: "person",
    appliedDate: "",
    rejectedDate: "2026-09-08",
  });
  assert.deepEqual(days(noEvent), [null, 7]);
});

test("a name an import left in the company field is never measured", () => {
  const rejected = [applied, ["2026-10-31", "Rejection", "automated"]];
  assert.equal(days(entry(rejected, { company: "Do Not Reply" })), null);
  assert.equal(days(entry(rejected, { company: "Asha Verma", coordinator: "asha verma" })), null);
});

test("a user's own note about silence is not a reply", () => {
  const silent = entry([applied, ["2026-10-20", "Marked as no reply"]], { stage: "No reply" });
  assert.equal(trackFor(silent).firstReply, null);
  const waiting = entry([applied, ["2026-09-20", "Still waiting"]], { stage: "Applied" });
  assert.equal(ownWaits([waiting], "2026-10-01")[0].waiting, 30);
});
