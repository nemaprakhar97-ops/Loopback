import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

// Transpile the module in memory. All data is synthetic.
const source = await readFile(new URL("./levels.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
});
const { redactNamedPeople, companyStats, viaAgency } = await import(
  "data:text/javascript;base64," + Buffer.from(outputText).toString("base64")
);

const row = (owner, extra = {}) => ({
  owner,
  review: {
    id: owner + Math.random(),
    company: "Sample Pay",
    agency: "",
    coordinator: "Test Recruiter",
    linkedinUrl: "https://www.linkedin.com/in/test-recruiter",
    rating: 2,
    promised: "no",
    onTime: "not-applicable",
    closure: "no",
    feedback: "None",
    rounds: [{ people: [{ name: "Test Interviewer" }] }],
    ...extra,
  },
});
const owners = (n) => Array.from({ length: n }, (_, i) => row("owner-" + i));

test("launch phase: names show from the first review", () => {
  const [r] = redactNamedPeople(owners(1), "someone-else");
  assert.equal(r.coordinator, "Test Recruiter");
  assert.equal(r.rounds[0].people[0].name, "Test Interviewer");
  assert.ok(!r.namesHidden);
});

test("with a minimum of 5, names stay hidden until 5 different people review them", () => {
  for (const [n, shown] of [
    [4, false],
    [5, true],
  ]) {
    const [r] = redactNamedPeople(owners(n), undefined, 5);
    assert.equal(r.coordinator, shown ? "Test Recruiter" : "");
    assert.equal(Boolean(r.linkedinUrl), shown);
    assert.equal(r.rounds[0].people[0].name, shown ? "Test Interviewer" : "");
    assert.equal(Boolean(r.namesHidden), !shown);
  }
});

test("with a minimum of 5, one account's repeat reviews count once and it sees its own names", () => {
  const rows = Array.from({ length: 6 }, () => row("same-owner"));
  assert.ok(redactNamedPeople(rows, "reader", 5).every((r) => r.coordinator === ""));
  assert.ok(redactNamedPeople(rows, "same-owner", 5).every((r) => r.coordinator !== ""));
});

test("company scores show from the first contributor, and a higher minimum still works", () => {
  assert.equal(companyStats(owners(1)).length, 1);
  assert.equal(companyStats(owners(2), 3).length, 0);
  assert.equal(companyStats(owners(3), 3).length, 1);
});

const own = {
  coordinator: "Company Person",
  rating: 5,
  promised: "no",
  onTime: "not-applicable",
  closure: "yes",
  feedback: "Generic",
};

test("only the company's own HR counts towards its score, never an agency recruiter", () => {
  const agency = { agency: "Sample Agency", rating: 1 };
  assert.equal(companyStats([row("a", agency)]).length, 0);
  const [s] = companyStats([
    row("a", { ...agency, companyHr: own }),
    row("b", { rating: 2 }),
    row("c", agency),
  ]);
  assert.equal(s.contributors, 2);
  assert.equal(s.rating, 3.5);
  assert.equal(s.decisionRate, 0.5);
  assert.equal(s.feedbackRate, 0.5);
});

test("the company's own HR follows the same minimum for names", () => {
  const rows = [row("a", { agency: "Sample Agency", companyHr: own })];
  assert.equal(redactNamedPeople(rows, "x")[0].companyHr.coordinator, "Company Person");
  const [hidden] = redactNamedPeople(rows, "x", 5);
  assert.equal(hidden.companyHr.coordinator, "");
  assert.equal(hidden.companyHr.rating, 5);
  assert.equal(hidden.namesHidden, true);
  assert.equal(redactNamedPeople(rows, "a", 5)[0].companyHr.coordinator, "Company Person");
});

test("an agency hiring for itself is rated as the company", () => {
  assert.ok(!viaAgency({ agency: " sample  agency", company: "Sample Agency" }));
  assert.ok(!viaAgency({ agency: "", company: "Sample Pay" }));
  assert.equal(companyStats([row("a", { agency: "SAMPLE PAY" })])[0].rating, 2);
});
