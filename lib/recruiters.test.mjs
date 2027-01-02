import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

// Transpile the pure scorecard module and its local imports in memory.
const dataUrl = (source) => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const compile = async (name) =>
  ts.transpileModule(await readFile(new URL(`./${name}.ts`, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
const typesUrl = dataUrl(await compile("types"));
const ratingsUrl = dataUrl(
  (await compile("ratings")).replace('from "./types"', `from "${typesUrl}"`),
);
const { recruiterProfiles, meters, sentiment, shares, profileHash, parseProfileHash } =
  await import(
    dataUrl(
      (await compile("recruiters"))
        .replace('from "./levels"', `from "${dataUrl(await compile("levels"))}"`)
        .replace('from "./ratings"', `from "${ratingsUrl}"`)
        .replace('from "./types"', `from "${typesUrl}"`),
    )
  );

// Synthetic test data only.
let n = 0;
const review = (over = {}) => ({
  id: "r" + ++n,
  processId: "p" + n,
  company: "Sample Co",
  role: "Analyst",
  coordinator: "Test Recruiter",
  linkedinUrl: "",
  agency: "",
  channel: "Email",
  period: "2026-12",
  rating: 4,
  promised: "yes",
  onTime: "yes",
  closure: "yes",
  feedback: "Actionable",
  outcome: "Rejected",
  isDemo: false,
  evidence: "Self-reported",
  createdAt: "2026-12-01",
  ...over,
});
const byId = (list, id) => list.find((m) => m.id === id);

test("sentiment splits 4-5 positive, 3 mixed, 1-2 negative and shares add to 100", () => {
  const s = sentiment([1, 2, 3, 4, 5, 5].map((rating) => review({ rating })));
  assert.deepEqual(s, { positive: 3, mixed: 1, negative: 2, total: 6 });
  const p = shares(s);
  assert.equal(p.positive + p.mixed + p.negative, 100);
  assert.deepEqual(shares({ positive: 0, mixed: 0, negative: 0, total: 0 }), {
    positive: 0,
    mixed: 0,
    negative: 0,
  });
});

test("meters count only reviews where the question applies", () => {
  const m = meters([
    review({ onTime: "no" }),
    review({ promised: "no", onTime: "not-applicable" }),
    review({ closure: "no", feedback: "Requested, no reply" }),
    review({ closure: "ongoing", feedback: "Not requested" }),
    review({ feedback: "Generic" }),
  ]);
  assert.deepEqual(byId(m, "on-time"), { ...byId(m, "on-time"), yes: 3, no: 1 });
  assert.deepEqual(byId(m, "closure"), { ...byId(m, "closure"), yes: 3, no: 1 });
  assert.deepEqual(byId(m, "feedback"), { ...byId(m, "feedback"), yes: 3, no: 1 });
  // Usefulness is asked only of reviews where some feedback was given.
  assert.deepEqual(byId(m, "useful"), { ...byId(m, "useful"), yes: 2, no: 1 });
});

test("individuals group by LinkedIn URL, else name and employer; unnamed reviews form no profile", () => {
  const list = recruiterProfiles(
    [
      review({ linkedinUrl: "https://www.linkedin.com/in/a/", coordinator: "A" }),
      review({ linkedinUrl: "https://www.linkedin.com/in/A", coordinator: "A. Person" }),
      review({ coordinator: "B", agency: "Agency One" }),
      review({ coordinator: " b ", agency: "agency one" }),
      review({ coordinator: "B", company: "Other Co" }),
      // Name hidden by the server until enough independent reviews exist.
      review({ coordinator: "", linkedinUrl: "", namesHidden: true }),
    ],
    "individual",
  );
  assert.deepEqual(
    list.map((p) => [p.name, p.reviews.length]),
    [
      ["A", 2],
      ["B", 2],
      ["B", 1],
    ],
  );
  assert.ok(list.every((p) => p.name));
});

test("agencies group by agency name and count the companies they hire for", () => {
  const list = recruiterProfiles(
    [
      review({ agency: "Agency One", company: "X", rating: 5 }),
      review({ agency: "agency  one", company: "Y", rating: 1 }),
      review({ agency: "" }),
    ],
    "agency",
  );
  assert.equal(list.length, 1);
  assert.equal(list[0].reviews.length, 2);
  assert.match(list[0].context, /2 companies/);
  assert.deepEqual(shares(list[0].sentiment), { positive: 50, mixed: 0, negative: 50 });
});

test("profile links round-trip through the URL hash", () => {
  const key = "https://www.linkedin.com/in/someone|x/y";
  const hash = profileHash("individual", key);
  assert.ok(!hash.slice(1).includes("#"));
  assert.deepEqual(parseProfileHash(hash), { kind: "individual", key });
  assert.deepEqual(parseProfileHash(profileHash("agency", "agency one")), {
    kind: "agency",
    key: "agency one",
  });
  assert.equal(parseProfileHash("#community"), null);
  assert.equal(parseProfileHash("#recruiters/other/x"), null);
  assert.equal(parseProfileHash("#recruiters/individual/%E0%A4%A"), null);
});

test("an agency recruiter and the company's own HR get separate profiles", () => {
  const both = review({
    company: "Sample Pay",
    agency: "Sample Agency",
    coordinator: "Agency Person",
    linkedinUrl: "",
    rating: 5,
    informed: "Yes",
    companyHr: {
      coordinator: "Company Person",
      rating: 1,
      promised: "no",
      onTime: "not-applicable",
      closure: "no",
      feedback: "None",
    },
  });
  const people = recruiterProfiles([both], "individual");
  const find = (name) => people.find((p) => p.name === name);
  assert.equal(people.length, 2);
  assert.equal(find("Agency Person").reviews[0].rating, 5);
  assert.equal(find("Agency Person").reviews[0].companyHr, undefined);
  assert.equal(find("Company Person").context, "Sample Pay");
  assert.equal(find("Company Person").reviews[0].rating, 1);
  assert.equal(find("Company Person").reviews[0].informed, undefined);
  const agencies = recruiterProfiles([both], "agency");
  assert.equal(agencies.length, 1);
  assert.equal(agencies[0].sentiment.negative, 0);
});
