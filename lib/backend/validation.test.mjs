import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

// Transpile the pure modules in memory; no runtime Workers API or test dependency needed.
const transpile = (source) =>
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
const dataUrl = (source) => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const typesUrl = dataUrl(
  transpile(await readFile(new URL("../types.ts", import.meta.url), "utf8")),
);
const ratingsUrl = dataUrl(
  transpile(await readFile(new URL("../ratings.ts", import.meta.url), "utf8")).replace(
    'from "./types"',
    `from "${typesUrl}"`,
  ),
);
const validationSource = transpile(
  await readFile(new URL("./validation.ts", import.meta.url), "utf8"),
)
  .replace('from "../types"', `from "${typesUrl}"`)
  .replace('from "../ratings"', `from "${ratingsUrl}"`);
const trackerUrl = dataUrl(
  transpile(await readFile(new URL("../tracker.ts", import.meta.url), "utf8")).replace(
    'from "./types"',
    `from "${typesUrl}"`,
  ),
);
const { ApiError, dateField, linkedInField, validateInterview, validateReview, reviewContext } =
  await import(dataUrl(validationSource));
const invalid = (operation, status = 400) =>
  assert.throws(operation, (error) => error instanceof ApiError && error.status === status);
const draft = () => ({
  company: "Sample Co",
  role: "Analyst",
  stage: "Interviewing",
  coordinator: "Coordinator",
  linkedinUrl: "",
  agency: "",
  channel: "Email",
  appliedDate: "2026-12-01",
  lastContact: "2026-12-10",
  nextUpdate: "2026-12-15",
  notes: "Private details never published",
  events: [],
});
const review = () => ({
  rating: 4,
  promised: "yes",
  onTime: "yes",
  closure: "ongoing",
  feedback: "Actionable",
  period: "December 2026",
});

test("calendar validation rejects normalized invalid dates and accepts leap days", () => {
  assert.equal(dateField("2028-02-29", "Date"), "2028-02-29");
  invalid(() => dateField("2026-02-29", "Date"));
  invalid(() => dateField("2026-04-31", "Date"));
  invalid(() => dateField("2026-13-01", "Date"));
  invalid(() => dateField("12/01/2026", "Date"));
  assert.equal(dateField("", "Date"), "");
});

test("LinkedIn identity normalization strips trackers without accepting spoofed hosts", () => {
  assert.equal(
    linkedInField("https://in.linkedin.com/in/Example-Person/?trk=tracking#fragment"),
    "https://www.linkedin.com/in/example-person",
  );
  assert.equal(linkedInField(""), "");
  for (const value of [
    "javascript:alert(1)",
    "http://linkedin.com/in/person",
    "https://linkedin.com.evil.test/in/person",
    "https://evil-linkedin.com/in/person",
    "https://attacker@linkedin.com/in/person",
    "https://linkedin.com:9443/in/person",
    "https://linkedin.com/company/person",
    "https://linkedin.com/in/a%2fb",
    "https://linkedin.com/in/a%5cb",
    "https://linkedin.com/in/a%00b",
  ])
    invalid(() => linkedInField(value));
});

test("journal validation strips untrusted ownership and reserved metadata", () => {
  const process = validateInterview({
    ...draft(),
    owner_id: "another-user",
    id: "forced-id",
    createdAt: "1990-01-01",
    isDemo: false,
  });
  assert.equal(process.company, "Sample Co");
  assert.equal(process.isDemo, false);
  assert.equal(Object.hasOwn(process, "owner_id"), false);
  assert.equal(Object.hasOwn(process, "id"), false);
  assert.equal(Object.hasOwn(process, "createdAt"), false);
  invalid(() => validateInterview({ ...draft(), isDemo: true }));
  invalid(() => validateInterview({ ...draft(), stage: "Hacked" }));
  invalid(() => validateInterview({ ...draft(), channel: "Unsafe" }));
});

test("journal validation caps notes, timelines and invalid or duplicate event identifiers", () => {
  invalid(() => validateInterview({ ...draft(), notes: "x".repeat(10001) }));
  const event = { id: "event-123456", date: "2026-12-01", title: "Interview", detail: "Completed" };
  invalid(() => validateInterview({ ...draft(), events: [event, event] }));
  invalid(() =>
    validateInterview({
      ...draft(),
      events: Array.from({ length: 101 }, (_, i) => ({
        ...event,
        id: `event-${i.toString().padStart(8, "0")}`,
      })),
    }),
  );
  invalid(() =>
    validateInterview({ ...draft(), events: [{ ...event, date: "2026-02-30T12:00:00Z" }] }),
  );
  invalid(() => validateInterview({ ...draft(), events: [{ ...event, id: "bad/id" }] }));
  const valid = validateInterview({
    ...draft(),
    events: [{ ...event, date: "2026-12-01T12:00:00+05:30" }],
  });
  assert.equal(valid.events[0].date, "2026-12-01T06:30:00.000Z");
});

test("reviews require deliberate, bounded ratings and never keep words", () => {
  for (const rating of [0, 6, 2.5, "5", null])
    invalid(() => validateReview({ ...review(), rating }));
  invalid(() => validateReview({ ...review(), informed: "Perhaps" }));
  const clean = validateReview({
    ...review(),
    title: "Private headline",
    comment: "Private words",
    informed: "Yes",
    schedule: "",
  });
  assert.ok(!JSON.stringify(clean).includes("Private"));
  assert.equal(clean.informed, "Yes");
  assert.ok(!("schedule" in clean));
  invalid(() => validateReview({ ...review(), feedback: "Definitely honest" }));
  assert.equal(
    validateReview({ ...review(), promised: "no", onTime: "yes" }).onTime,
    "not-applicable",
  );
});

test("public review context never includes private notes, dates or event history", () => {
  const snapshot = reviewContext({
    ...draft(),
    id: "record-12345",
    events: [
      { id: "event-12345", date: "2026-12-10", title: "Private", detail: "Salary negotiation" },
    ],
    notes: "Sensitive salary details",
  });
  assert.deepEqual(Object.keys(snapshot).sort(), [
    "agency",
    "channel",
    "company",
    "coordinator",
    "linkedinUrl",
    "outcome",
    "role",
  ]);
  assert.equal(snapshot.outcome, "Interviewing");
  assert.equal(Object.hasOwn(snapshot, "notes"), false);
  assert.equal(Object.hasOwn(snapshot, "events"), false);
  assert.equal(Object.hasOwn(snapshot, "lastContact"), false);
});

test("a plain application is not counted as an interview, and ghosting has its own stage", async () => {
  const { stageForOutcome, CLOSED_STAGES } = await import(typesUrl);
  const applied = validateInterview({ ...draft(), stage: "Applied", rounds: [] });
  assert.notEqual(applied.interviewed, true);
  const ghosted = validateInterview({ ...draft(), stage: "No reply", result: "No response" });
  assert.equal(ghosted.stage, "No reply");
  assert.ok(CLOSED_STAGES.includes("No reply"));
  assert.equal(stageForOutcome("No response", "Interviewing"), "No reply");
  assert.equal(stageForOutcome("Qualified", "Assignment"), "Assignment");
  assert.equal(stageForOutcome("Awaiting decision", "Applied"), "Interviewing");
  assert.equal(stageForOutcome("Choose", "Screening"), "Screening");
  assert.equal(stageForOutcome("Withdrew", "Interviewing"), "Withdrawn");
});

test("check-ins flag overdue promises and long silences, and record the answer", async () => {
  const { checkIns, answerCheckIn, followUpMessage, QUIET_DAYS } = await import(trackerUrl);
  const base = { ...draft(), events: [], interviewed: true };
  const today = "2026-12-20";
  const items = checkIns(
    [
      { ...base, id: "promised", nextUpdate: "2026-12-15", lastContact: "2026-12-10" },
      { ...base, id: "future", nextUpdate: "2026-12-25", lastContact: "2026-12-10" },
      { ...base, id: "today", nextUpdate: "2026-12-20", lastContact: "2026-12-10" },
      { ...base, id: "quiet", nextUpdate: "", lastContact: "2026-11-30" },
      { ...base, id: "recent", nextUpdate: "", lastContact: "2026-12-18" },
      { ...base, id: "closed", stage: "Rejected", nextUpdate: "2026-12-01" },
      { ...base, id: "ghosted", stage: "No reply", nextUpdate: "2026-12-01" },
      {
        ...base,
        id: "just-applied",
        stage: "Applied",
        interviewed: false,
        nextUpdate: "",
        lastContact: "",
        appliedDate: "2026-11-01",
      },
    ],
    today,
  );
  assert.deepEqual(
    items.map((i) => [i.process.id, i.reason, i.days]),
    [
      ["quiet", "quiet", 20],
      ["promised", "promised", 5],
    ],
  );
  assert.ok(QUIET_DAYS <= 20);
  const p = { ...base, id: "x", nextUpdate: "2026-12-15", lastContact: "2026-12-10" };
  const replied = answerCheckIn(p, "replied", today);
  assert.equal(replied.lastContact, today);
  assert.equal(replied.nextUpdate, "");
  assert.match(replied.events.at(-1).detail, /10 days/);
  const waiting = answerCheckIn(p, "waiting", today);
  assert.equal(waiting.nextUpdate, "2026-12-23");
  assert.equal(waiting.stage, p.stage);
  const ghosted = answerCheckIn(p, "ghosted", today);
  assert.equal(ghosted.stage, "No reply");
  assert.equal(ghosted.result, "No response");
  // Every answer still passes server validation.
  for (const next of [replied, waiting, ghosted])
    assert.doesNotThrow(() => validateInterview(next));
  assert.match(followUpMessage({ ...p, coordinator: "Kavya Iyer" }), /^Hi Kavya,/);
  assert.match(followUpMessage({ ...p, coordinator: "" }), /^Hello,/);
});
