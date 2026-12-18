import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";

// Transpile the grouping module and its local imports into a temporary folder.
// All data below is synthetic.
const dir = await mkdtemp(join(tmpdir(), "groups-"));
for (const name of ["groups", "email-import", "types", "tracker"]) {
  const source = await readFile(new URL(`./${name}.ts`, import.meta.url), "utf8");
  const out = ts
    .transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    })
    .outputText.replace(/from "\.\/([a-z-]+)"/g, 'from "./$1.js"');
  await writeFile(join(dir, `${name}.js`), out);
}
const { groupRecords, stepsFor, trackFor, averageFirstReply } = await import(
  join(dir, "groups.js")
);
const { matchProcess, senderType, classifyEmail } = await import(join(dir, "email-import.js"));

const entry = (id, company, role, events, extra = {}) => ({
  id,
  company,
  role,
  stage: "Applied",
  coordinator: "",
  linkedinUrl: "",
  agency: "",
  channel: "Email",
  appliedDate: events[0]?.date ?? "",
  lastContact: "",
  nextUpdate: "",
  notes: "",
  events: events.map((e, i) => ({ id: id + i, detail: "", ...e })),
  ...extra,
});

test("one company's applications are grouped, with HRs and agencies", () => {
  const records = [
    entry("a", "Sample Bank", "Analyst", [{ date: "2026-12-07", title: "Application received" }], {
      coordinator: "Asha Rao",
    }),
    entry(
      "b",
      "Sample Bank Ltd",
      "Manager",
      [{ date: "2026-12-11", title: "Application received" }],
      {
        agency: "Example Search",
        coordinator: "Ravi Iyer",
      },
    ),
    entry("c", "Other Co", "Lead", [{ date: "2026-12-01", title: "Application received" }]),
  ];
  const groups = groupRecords(records, "company");
  assert.equal(groups.length, 2);
  assert.equal(groups[0].name, "Sample Bank");
  assert.equal(groups[0].tracks.length, 2);
  assert.deepEqual(groups[0].people.sort(), ["Asha Rao", "Ravi Iyer"]);
  assert.deepEqual(groups[0].others, ["Example Search"]);
  const agencies = groupRecords(records, "agency");
  assert.equal(agencies[0].name, "Example Search");
  assert.equal(agencies.at(-1).name, "Direct, no agency");
});

test("the scale shows days between steps and who sent each email", () => {
  const p = entry("a", "Sample Bank", "Analyst", [
    { date: "2026-12-07", title: "Application received", from: "automated" },
    { date: "2026-12-08", title: "Application received", from: "automated" },
    { date: "2026-12-11", title: "Rejection", from: "automated" },
  ]);
  const steps = stepsFor(p);
  // The duplicate confirmation is folded into the first.
  assert.deepEqual(
    steps.map((s) => [s.title, s.gap, s.from]),
    [
      ["Application received", null, "automated"],
      ["Rejection", 4, "automated"],
    ],
  );
  const track = trackFor(p);
  assert.deepEqual(track.firstReply, { days: 4, from: "automated", title: "Rejection" });
  assert.deepEqual(averageFirstReply([track, trackFor(entry("b", "X", "Y", []))]), {
    days: 4,
    count: 1,
  });
});

test("separate applications at one company stay separate", () => {
  const existing = entry("a", "Sample Bank", "Analyst", [
    { date: "2026-12-07", title: "Application received" },
  ]);
  const draft = (role, kind = "applied", date = "2026-12-11") => ({
    kind,
    company: "Sample Bank",
    role,
    portal: "",
    date,
    senderDomain: "samplebank.example",
    subject: "",
  });
  assert.equal(matchProcess([existing], draft("Manager")), undefined);
  assert.equal(matchProcess([existing], draft("")), undefined);
  assert.equal(matchProcess([existing], draft("analyst")).id, "a");
  // A rejection without a role still finds the open application.
  assert.equal(matchProcess([existing], draft("", "rejected")).id, "a");
});

test("automated senders and people are told apart", () => {
  assert.equal(senderType("Workday <samplebank@myworkday.com>").automated, true);
  assert.equal(senderType("Sample Bank Careers <careers@samplebank.example>").automated, true);
  assert.equal(senderType("no-reply@samplebank.example").automated, true);
  assert.equal(senderType("Sample <talent@samplebank.example>").automated, true);
  assert.deepEqual(senderType("Asha Rao <asha.rao@samplebank.example>"), {
    automated: false,
    person: "Asha Rao",
  });
});

test("LinkedIn and Indeed application emails are recognised", () => {
  const now = new Date("2026-12-17T10:00:00Z");
  const linkedin = classifyEmail(
    {
      from: "LinkedIn <jobs-noreply@linkedin.com>",
      subject: "Your application was sent to Sample Bank",
      text: "Your application was sent to Sample Bank. Senior Analyst. Similar jobs you may like.",
      date: "Mon, 7 Dec 2026 10:00:00 +0530",
    },
    now,
  );
  assert.equal(linkedin.kind, "applied");
  assert.equal(linkedin.company, "Sample Bank");
  assert.equal(linkedin.portal, "LinkedIn");
  assert.equal(linkedin.automated, true);
  const indeed = classifyEmail(
    {
      from: "Indeed Apply <indeedapply@indeed.com>",
      subject: "Indeed Application: Credit Analyst",
      text: "Your application has been submitted. The following items were sent to Example Finance.",
      date: "Mon, 7 Dec 2026 10:00:00 +0530",
    },
    now,
  );
  assert.equal(indeed.kind, "applied");
  assert.equal(indeed.company, "Example Finance");
});

test("applications the user sent with a CV are recognised", () => {
  const now = new Date("2026-12-17T10:00:00Z");
  const sent = {
    from: "Example User <user@example.test>",
    to: "Asha Rao <asha.rao@samplebank.example>",
    subject: "Application for Credit Risk Analyst - Example User",
    text: "Dear Asha,\nI am writing to apply for the Credit Risk Analyst role at Sample Bank. Please find attached my resume.",
    date: "Mon, 7 Dec 2026 10:00:00 +0530",
    hasCv: true,
  };
  const draft = classifyEmail(sent, now, "user@example.test");
  assert.equal(draft.kind, "applied");
  assert.equal(draft.outgoing, true);
  assert.equal(draft.company, "Sample Bank");
  assert.equal(draft.role, "Credit Risk Analyst");
  assert.equal(draft.person, "Asha Rao");
  assert.equal(draft.senderDomain, "samplebank.example");
  // Company from the recipient's domain when the wording names none.
  const short = classifyEmail(
    { ...sent, text: "Hello, please find attached my CV for the analyst opening." },
    now,
    "user@example.test",
  );
  assert.equal(short.company, "Samplebank");
  // The user's other emails are ignored, even from their own address.
  assert.equal(
    classifyEmail(
      { ...sent, subject: "Dinner on Friday?", text: "Are you free?", hasCv: false },
      now,
      "user@example.test",
    ),
    null,
  );
  // A personal address without the account address needs wording and a CV.
  const personal = { ...sent, from: "Example User <example.user@gmail.com>" };
  assert.equal(classifyEmail({ ...personal, hasCv: false }, now)?.outgoing, undefined);
  assert.equal(classifyEmail(personal, now).outgoing, true);
});

test("the user's own application starts the scale and an acknowledgement is the first reply", () => {
  const p = entry("a", "Sample Bank", "Analyst", [
    { date: "2026-12-07", title: "You applied", from: "you" },
    { date: "2026-12-07", title: "Application received", from: "automated" },
    { date: "2026-12-12", title: "Interview invitation", from: "person" },
  ]);
  const track = trackFor(p);
  assert.deepEqual(
    track.steps.map((s) => [s.title, s.gap]),
    [
      ["You applied", null],
      ["Application received", 0],
      ["Interview invitation", 5],
    ],
  );
  assert.deepEqual(track.firstReply, { days: 0, from: "automated", title: "Application received" });
});

test("rejections are split into automatic (ATS) and by a person, and a person's reply is tracked", () => {
  const records = [
    entry("a", "Sample Bank", "Analyst", [
      { date: "2026-12-01", title: "Application received", from: "automated" },
      { date: "2026-12-02", title: "Rejection", from: "automated" },
    ]),
    entry("b", "Sample Bank", "Manager", [
      { date: "2026-12-01", title: "Application received", from: "automated" },
      { date: "2026-12-03", title: "Interview invitation", from: "automated" },
      { date: "2026-12-09", title: "Rejection", from: "person" },
    ]),
  ];
  const [group] = groupRecords(records, "company");
  assert.deepEqual(group.rejections, { automated: 1, person: 1, unknown: 0 });
  const b = group.tracks.find((t) => t.process.id === "b");
  assert.deepEqual(b.firstReply, { days: 2, from: "automated", title: "Interview invitation" });
  assert.deepEqual(b.firstPersonReply, { days: 8, title: "Rejection" });
  assert.deepEqual(averageFirstReply(group.tracks, true), { days: 8, count: 1 });
  // "Do not reply" wording marks an email as automatic even under a person's name.
  const draft = classifyEmail(
    {
      from: "Riya Menon <riya.menon@samplebank.example>",
      subject: "Your application",
      text: "Unfortunately we will not be moving forward with your application. This is an automated message.",
      date: "Mon, 7 Dec 2026 10:00:00 +0530",
    },
    new Date("2026-12-17T10:00:00Z"),
  );
  assert.equal(draft.kind, "rejected");
  assert.equal(draft.automated, true);
});
