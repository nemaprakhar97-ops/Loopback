import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";

// Transpile the module and its local imports into a temporary folder. All data is synthetic.
const dir = await mkdtemp(join(tmpdir(), "ratings-"));
for (const name of ["ratings", "types"]) {
  const source = await readFile(new URL(`./${name}.ts`, import.meta.url), "utf8");
  const out = ts
    .transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    })
    .outputText.replace(/from "\.\/([a-z-]+)"/g, 'from "./$1.js"');
  await writeFile(join(dir, `${name}.js`), out);
}
const {
  suggestionPrompt,
  hrScore,
  personScore,
  withScores,
  ratedRounds,
  tally,
  cleanSuggestion,
  applyToRounds,
} = await import(join(dir, "ratings.js"));

const person = (extra = {}) => ({
  name: "Test Person",
  rating: 0,
  conduct: "Not recorded",
  balance: "Not discussed",
  ...extra,
});
const round = (...people) => ({
  kind: "Hiring manager",
  result: "Rejected",
  feedback: "Not provided",
  minutes: 0,
  people,
});

test("HR ratings follow the answers", () => {
  const all = (v) => ({ informed: v, schedule: v, followup: v, promised: "no" });
  assert.equal(hrScore({ ...all("Yes"), closure: "yes", feedback: "Actionable" }), 5);
  assert.equal(hrScore({ ...all("No"), closure: "no", feedback: "None" }), 1);
  assert.equal(
    hrScore({ informed: "No", followup: "Yes", closure: "yes", feedback: "Requested, no reply" }),
    3,
  );
});

test("an answer never given, and a running process, do not count against anyone", () => {
  assert.equal(hrScore({ closure: "ongoing", feedback: "None" }), 0);
  assert.equal(
    hrScore({ informed: "Yes", schedule: "Yes", closure: "ongoing", feedback: "None" }),
    5,
  );
  assert.equal(hrScore({ closure: "yes", feedback: "Not requested" }), 0, "one answer is too few");
  assert.equal(personScore(person({ prepared: "No" })), 0);
});

test("interviewer ratings follow the answers, and a chosen rating wins", () => {
  const poor = person({
    relevant: "No",
    engaged: "No",
    conduct: "Dismissive",
    balance: "Seemed poor",
  });
  const good = person({ conduct: "Respectful", engaged: "Yes" });
  const [r] = withScores([round(poor, good, { ...poor, rating: 3 })]);
  assert.deepEqual(
    r.people.map((p) => p.rating),
    [1, 5, 3],
  );
});

test("tallies count both answer styles and skip blanks", () => {
  assert.deepEqual(tally(["Yes", "no", "", undefined, "yes"]), { yes: 2, no: 1 });
});

test("suggestions keep listed choices for real interviewers, and never erase an answer", () => {
  const rounds = [round(person({ prepared: "Yes" }))];
  const s = cleanSuggestion(
    {
      hr: { informed: "no", feedback: "Terrible", rating: "9" },
      people: [
        { id: "0.0", prepared: "", relevant: "No", conduct: "Evil", rating: 2 },
        { id: "3.0", relevant: "No" },
        { id: "__proto__", relevant: "No" },
      ],
    },
    rounds,
  );
  assert.equal(s.hr.informed, "No");
  assert.equal(s.hr.feedback, "");
  assert.equal(s.hr.rating, 0);
  assert.deepEqual(Object.keys(s.people), ["0.0"]);
  const [r] = applyToRounds(rounds, s.people);
  assert.deepEqual(r.people[0], person({ prepared: "Yes", relevant: "No", rating: 2 }));
  assert.doesNotThrow(() => cleanSuggestion(null, rounds));
});

test("people without any rating are left out of shared rounds", () => {
  const [r] = ratedRounds([
    round(person(), person({ name: "One answer", prepared: "No" }), person({ rating: 4 })),
  ]);
  assert.deepEqual(
    r.people.map((p) => p.name),
    ["One answer", "Test Person"],
  );
  assert.equal(ratedRounds([round(person())]).length, 1, "the round itself stays");
});

test("the company's own HR is suggested separately, and only through an agency", () => {
  const { hr, companyHr } = cleanSuggestion(
    { hr: { informed: "Yes" }, companyHr: { coordinator: " Test HR ", informed: "no", rating: 8 } },
    [],
  );
  assert.equal(hr.informed, "Yes");
  assert.equal(companyHr.informed, "No");
  assert.equal(companyHr.coordinator, "Test HR");
  assert.equal(companyHr.rating, 0);
  assert.equal(cleanSuggestion({ companyHr: { coordinator: {} } }, []).companyHr.coordinator, "");
  assert.match(suggestionPrompt("Test Person", [], "Sample Pay"), /Sample Pay's own HR/);
  assert.match(suggestionPrompt("Test Person", []), /companyHr: leave everything empty/);
});
