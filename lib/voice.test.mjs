import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";

// All names, companies and accounts below are synthetic.
const dir = await mkdtemp(join(tmpdir(), "voice-"));
for (const name of ["voice", "wav", "email-import", "types", "tracker"]) {
  const source = await readFile(new URL(`./${name}.ts`, import.meta.url), "utf8");
  const out = ts
    .transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    })
    .outputText.replace(/from "\.\/([a-z-]+)"/g, 'from "./$1.js"');
  await writeFile(join(dir, `${name}.js`), out);
}
const v = await import(join(dir, "voice.js"));
const { splitPoints, encodeWav, RATE } = await import(join(dir, "wav.js"));

const TODAY = "2026-12-22"; // a Tuesday
const SAID =
  "Yesterday I had the technical round at Sample Bank for the analyst role. Asha from HR set it up and Vikram Rao took it for 45 minutes. He was excellent. They will reply by Friday.";
const ANSWER = {
  company: "Sample Bank",
  role: "Analyst",
  agency: "",
  source: "not mentioned",
  channel: "whatsapp",
  result: "Awaiting decision",
  quality: "",
  hrName: "Asha",
  hrRating: 0,
  appliedDate: "",
  interviewDate: "2026-12-21",
  nextUpdate: "2026-12-25",
  elapsedDays: 0,
  extraMinutes: 0,
  rounds: [
    {
      kind: "Technical",
      result: "Awaiting decision",
      feedback: "",
      minutes: 45,
      people: [{ name: "Vikram Rao", rating: 5, conduct: "Respectful", balance: "" }],
    },
  ],
  summary: "I had a technical round.",
};
const blank = {
  id: "",
  company: "",
  role: "",
  stage: "Applied",
  coordinator: "",
  linkedinUrl: "",
  agency: "",
  channel: "Email",
  appliedDate: "",
  lastContact: "",
  nextUpdate: "",
  notes: "",
  events: [],
};
const details = (change = {}, said = SAID) => v.cleanDetails({ ...ANSWER, ...change }, said, TODAY);

test("the prompt gives the model a calendar with correct weekdays", () => {
  const prompt = v.detailsPrompt(TODAY);
  assert.match(prompt, /Today is Tue 2026-12-22/);
  assert.match(prompt, /Fri 2026-12-25/);
});

test("a clean answer keeps what was said and drops filler words", () => {
  const d = details();
  assert.equal(d.channel, "WhatsApp");
  assert.equal(d.source, "");
  assert.equal(d.rounds[0].feedback, "Not recorded");
  assert.equal(d.rounds[0].people[0].rating, 5);
});

test("invented people, impossible dates, scores and choices are dropped", () => {
  const d = details({
    hrName: "Priya Example",
    hrRating: 7,
    interviewDate: "2027-01-05",
    nextUpdate: "2026-02-30",
    result: "Hired!",
    rounds: [{ kind: "Chat", minutes: -5, people: [{ name: "The Interviewer", rating: "bad" }] }],
  });
  assert.equal(d.hrName, "");
  assert.equal(d.hrRating, 0);
  assert.equal(d.interviewDate, "");
  assert.equal(d.nextUpdate, "");
  assert.equal(d.result, "");
  assert.deepEqual(d.rounds[0], {
    kind: "Interview",
    result: "Awaiting decision",
    feedback: "Not recorded",
    minutes: 0,
    people: [{ name: "", rating: 0, conduct: "Not recorded", balance: "Not discussed" }],
  });
});

test("names survive when the transcript is in Devanagari", () => {
  assert.equal(details({}, "कल आशा ने सैंपल बैंक में इंटरव्यू कराया था").hrName, "Asha");
});

test("nonsense from the model becomes an empty form, not an error", () => {
  for (const raw of [null, [], "text", { rounds: "none", company: 4 }]) {
    const d = v.cleanDetails(raw, SAID, TODAY);
    assert.equal(d.company, "");
    assert.deepEqual(d.rounds, []);
  }
});

test("a new entry is filled, with the words in private notes", () => {
  const p = v.applyDetails(blank, details(), SAID, TODAY);
  assert.equal(p.stage, "Interviewing");
  assert.equal(p.coordinator, "Asha");
  assert.equal(p.lastContact, "2026-12-21");
  assert.equal(p.nextUpdate, "2026-12-25");
  assert.ok(p.notes.endsWith(SAID));
  assert.equal(p.events[0].title, "Technical round");
  assert.deepEqual(v.missing(p), ["date you applied"]);
});

test("an existing entry keeps its own facts and gains the round and the outcome", () => {
  const first = { kind: "HR screening", result: "Qualified", feedback: "Generic", minutes: 20 };
  const base = {
    ...blank,
    id: "entry-001",
    company: "Sample Bank Ltd",
    role: "Senior analyst",
    stage: "Interviewing",
    coordinator: "Meera Example",
    channel: "Referral",
    lastContact: "2026-12-22",
    nextUpdate: "2026-12-24",
    notes: "Earlier note",
    rounds: [{ ...first, people: [{ name: "" }] }],
  };
  const p = v.applyDetails(base, details({ result: "Rejected" }), SAID, TODAY);
  assert.equal(p.company, "Sample Bank Ltd");
  assert.equal(p.role, "Senior analyst");
  assert.equal(p.coordinator, "Meera Example");
  assert.equal(p.channel, "Referral");
  assert.equal(p.lastContact, "2026-12-22");
  assert.equal(p.stage, "Rejected");
  assert.equal(p.nextUpdate, "");
  assert.equal(p.rounds.length, 2);
  assert.ok(p.notes.startsWith("Earlier note"));
  // Asha is not this entry's HR contact, so only the interviewer is asked about.
  assert.deepEqual(
    v.namedPeople(p, details()).map((x) => [x.key, x.name, x.as]),
    [["1.0", "Vikram Rao", "round 2 interviewer"]],
  );
});

test("a full notes field is never cut to fit a transcript", () => {
  const p = v.applyDetails({ ...blank, notes: "x".repeat(9990) }, details(), SAID, TODAY);
  assert.equal(p.notes.length, 10000);
  assert.ok(p.notes.startsWith("x".repeat(9990)));
});

test("an outcome that isn't mentioned never reopens a closed entry", () => {
  const closed = { ...blank, stage: "Rejected" };
  assert.equal(v.applyDetails(closed, details({ result: "" }), SAID, TODAY).stage, "Rejected");
});

test("picking a profile records it on the right person", () => {
  const p = v.applyDetails(blank, details(), SAID, TODAY);
  assert.deepEqual(
    v.namedPeople(p, details()).map((x) => x.key),
    ["hr", "0.0"],
  );
  const url = "https://www.linkedin.com/in/vikram-rao-example";
  const linked = v.linkPerson(v.linkPerson(p, "0.0", url), "hr", url + "-hr");
  assert.equal(linked.rounds[0].people[0].linkedinUrl, url);
  assert.equal(linked.linkedinUrl, url + "-hr");
});

test("a note goes to the matching application, and never silently to another role", () => {
  const a = { ...blank, id: "a", company: "Sample Bank Ltd", role: "Analyst" };
  const b = { ...a, id: "b", role: "Manager" };
  assert.equal(v.likelyEntries([b, a], details()).match.id, "a");
  assert.equal(v.likelyEntries([b], details()).match, undefined);
  assert.equal(v.likelyEntries([b], details()).options.length, 1);
  assert.equal(v.likelyEntries([b], details({ role: "" })).match.id, "b");
  assert.equal(v.likelyEntries([a, b], details({ role: "" })).match, undefined);
});

test("search results become profile choices, closest name first", () => {
  const only = (url) => {
    const m = /^https:\/\/(?:\w+\.)?linkedin\.com\/in\/([\w-]+)/.exec(url);
    if (!m) throw new Error("no");
    return "https://www.linkedin.com/in/" + m[1];
  };
  const found = v.profileMatches(
    [
      { url: "https://linkedin.com/company/sample", title: "Sample Bank | LinkedIn" },
      { url: "https://in.linkedin.com/in/vik", title: "Vik Example - Chef | LinkedIn" },
      {
        url: "https://linkedin.com/in/vikram",
        title: "Vikram Rao – Lead &amp; Analyst – Sample Bank | LinkedIn",
      },
      { url: "https://www.linkedin.com/in/vikram", title: "Duplicate" },
    ],
    "Vikram Rao",
    "Sample Bank Ltd",
    only,
  );
  assert.deepEqual(found, [
    {
      name: "Vikram Rao",
      headline: "Lead & Analyst · Sample Bank",
      url: "https://www.linkedin.com/in/vikram",
      sure: true,
    },
    { name: "Vik Example", headline: "Chef", url: "https://www.linkedin.com/in/vik", sure: false },
  ]);
  assert.deepEqual(v.profileMatches(undefined, "x", "", only), []);
});

test("a profile is only sure when the full name and the company both match", () => {
  const sure = (title, name = "Vikram Rao", company = "Sample Bank") =>
    v.profileMatches([{ url: "https://x", title }], name, company, (u) => u)[0].sure;
  assert.equal(sure("Vikram Rao - Lead - Sample Bank | LinkedIn"), true);
  assert.equal(sure("Vikram Rao - Lead - Other Company | LinkedIn"), false);
  assert.equal(sure("Vikram Raonate - Lead - Sample Bank | LinkedIn"), false);
  assert.equal(sure("Vikram Rao - Lead - Sample Bank | LinkedIn", "Vikram"), false);
  assert.equal(sure("Vikram Rao - Lead - Sample Bank | LinkedIn", "Vikram Rao", ""), false);
});

test("long recordings are cut at a quiet moment and nothing is lost", () => {
  const samples = new Float32Array(RATE * 130).fill(0.5);
  samples.fill(0, RATE * 50, RATE * 51); // a pause at 50 seconds
  const parts = splitPoints(samples);
  assert.ok(parts[0][1] > RATE * 50 && parts[0][1] < RATE * 51);
  assert.equal(parts[0][0], 0);
  parts.slice(1).forEach(([from], i) => assert.equal(from, parts[i][1]));
  assert.equal(parts.at(-1)[1], samples.length);
  assert.ok(parts.every(([from, to]) => to - from <= RATE * 55));
  const wav = Buffer.from(encodeWav(samples.subarray(0, RATE)));
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.length, 44 + RATE * 2);
  assert.ok(wav.toString("base64").startsWith("UklGR"));
});
