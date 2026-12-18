import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import ts from "typescript";

// All emails below are synthetic. Company names are fictional or generic.
const transpile = (source) =>
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
const dataUrl = (source) => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const {
  classifyEmail,
  forwardingConfirmation,
  unwrapForward,
  applyImport,
  newProcessFromImport,
  matchProcess,
  companyKey,
} = await import(
  dataUrl(transpile(await readFile(new URL("./email-import.ts", import.meta.url), "utf8")))
);
const now = new Date("2026-12-17T10:00:00Z");
const email = (from, subject, text, date = "Mon, 7 Dec 2026 10:00:00 +0530") => ({
  from,
  subject,
  text,
  date,
});

test("application confirmation from Workday", () => {
  const draft = classifyEmail(
    email(
      "Sample Bank Careers <samplebank@myworkday.com>",
      "Thank you for applying to Sample Bank",
      "Dear candidate,\nThank you for your application for the Credit Analyst position at Sample Bank. We will review it shortly.",
    ),
    now,
  );
  assert.equal(draft.kind, "applied");
  assert.equal(draft.portal, "Workday");
  assert.equal(draft.company, "Sample Bank");
  assert.equal(draft.role, "Credit Analyst");
  assert.equal(draft.date, "2026-12-07");
  assert.equal(draft.senderDomain, "myworkday.com");
});

test("rejection wins over thank-you wording", () => {
  const draft = classifyEmail(
    email(
      "Talent Team <no-reply@greenhouse.io>",
      "Your application to Example Labs",
      "Thank you for applying to Example Labs. Unfortunately, we have decided to move forward with other candidates for the Data Engineer role.",
      "Fri, 11 Dec 2026 09:00:00 +0530",
    ),
    now,
  );
  assert.equal(draft.kind, "rejected");
  assert.equal(draft.company, "Example Labs");
  assert.equal(draft.portal, "Greenhouse");
});

test("offer, interview and assessment", () => {
  assert.equal(
    classifyEmail(
      email("hr@example.in", "Offer letter", "We are pleased to offer you the role."),
      now,
    ).kind,
    "offer",
  );
  assert.equal(
    classifyEmail(
      email(
        "recruiter@example.in",
        "Interview invitation",
        "We would like to invite you for an interview.",
      ),
      now,
    ).kind,
    "interview",
  );
  assert.equal(
    classifyEmail(
      email(
        "jobs@hackerrank.com",
        "Your coding test",
        "Please complete the HackerRank coding test.",
      ),
      now,
    ).kind,
    "assessment",
  );
});

test("company falls back to the sender's own domain", () => {
  const draft = classifyEmail(
    email("Priya <priya@acmeworks.co.in>", "Interview invitation", "Can we schedule an interview?"),
    now,
  );
  assert.equal(draft.company, "Priya");
  const second = classifyEmail(
    email("careers@acmeworks.co.in", "Interview invitation", "Can we schedule an interview?"),
    now,
  );
  assert.equal(second.company, "Acmeworks");
});

test("job alerts, newsletters and personal mail are ignored", () => {
  assert.equal(
    classifyEmail(
      email(
        "jobalerts@naukri.com",
        "Job alert: 25 new jobs for you",
        "Apply now to jobs matching your profile.",
      ),
      now,
    ),
    null,
  );
  assert.equal(
    classifyEmail(email("friend@gmail.com", "Dinner on Friday?", "Are you free?"), now),
    null,
  );
});

test("manual forwards are unwrapped to the original sender and date", () => {
  const raw = email(
    "Me <me@gmail.com>",
    "Fwd: Application received",
    "FYI\n\n---------- Forwarded message ---------\nFrom: Example Co Careers <careers@example-co.com>\nDate: Tue, 1 Dec 2026 at 11:00\nSubject: Application received\nTo: me@gmail.com\n\nWe have received your application for the Analyst role.",
  );
  const unwrapped = unwrapForward(raw);
  assert.equal(unwrapped.subject, "Application received");
  assert.match(unwrapped.from, /careers@example-co\.com/);
  const draft = classifyEmail(raw, now);
  assert.equal(draft.kind, "applied");
  assert.equal(draft.senderDomain, "example-co.com");
});

test("forwarding confirmations from Gmail are recognised, links limited to provider hosts", () => {
  const gmail = forwardingConfirmation(
    email(
      "Gmail Team <forwarding-noreply@google.com>",
      "(#123456789) Gmail Forwarding Confirmation - Receive Mail from someone@gmail.com",
      "To allow someone@gmail.com to automatically forward mail to your address, please click the link below to confirm the request:\n\nhttps://mail-settings.google.com/mail/vf-abc123\n\nConfirmation code: 123456789",
    ),
  );
  assert.deepEqual(gmail, {
    provider: "Gmail",
    code: "123456789",
    link: "https://mail-settings.google.com/mail/vf-abc123",
  });
  const spoof = forwardingConfirmation(
    email(
      "Gmail Team <forwarding-noreply@google.com>",
      "Forwarding confirmation",
      "Confirm here: https://hostile.example.test/vf and code 4444",
    ),
  );
  assert.equal(spoof.link, "");
  assert.equal(
    forwardingConfirmation(email("x@hostile.example.test", "Confirm forwarding", "code 1234")),
    null,
  );
});

test("imports update an existing application and record days since applying", () => {
  const process = {
    id: "p1",
    company: "Sample Bank Ltd",
    role: "Credit Analyst",
    stage: "Applied",
    coordinator: "",
    linkedinUrl: "",
    agency: "",
    channel: "Job portal",
    appliedDate: "2026-12-07",
    lastContact: "",
    nextUpdate: "2026-12-20",
    notes: "",
    events: [],
  };
  const draft = {
    kind: "rejected",
    company: "Sample Bank",
    role: "",
    portal: "Workday",
    date: "2026-12-11",
    senderDomain: "myworkday.com",
    subject: "Your application",
  };
  assert.equal(companyKey("Sample Bank Ltd"), companyKey("Sample Bank"));
  assert.equal(matchProcess([process], draft).id, "p1");
  const next = applyImport(process, draft);
  assert.equal(next.stage, "Rejected");
  assert.equal(next.result, "Rejected");
  assert.equal(next.lastContact, "2026-12-11");
  assert.equal(next.nextUpdate, "");
  assert.equal(next.source, "Workday");
  assert.match(next.events[0].detail, /4 days after applying/);
  // A late, older interview email never reopens a closed application.
  const late = applyImport(next, { ...draft, kind: "interview", date: "2026-12-09" });
  assert.equal(late.stage, "Rejected");
  assert.equal(late.lastContact, "2026-12-11");
});

test("a new application is created from an import", () => {
  const created = newProcessFromImport({
    kind: "applied",
    company: "",
    role: "",
    portal: "Naukri",
    date: "2026-12-02",
    senderDomain: "naukri.com",
    subject: "Applied successfully",
  });
  assert.equal(created.company, "Unknown company");
  assert.equal(created.stage, "Applied");
  assert.equal(created.appliedDate, "2026-12-02");
  assert.equal(created.channel, "Job portal");
  assert.equal(created.events.length, 1);
});

// The batch reader needs postal-mime from node_modules, so it is written inside the repo.
const workDir = new URL("../work/mail-parse-test/", import.meta.url);
await mkdir(workDir, { recursive: true });
await writeFile(
  new URL("mail-parse.mjs", workDir),
  transpile(await readFile(new URL("./mail-parse.ts", import.meta.url), "utf8")),
);
const { readEmail } = await import(new URL("mail-parse.mjs", workDir));
const eml = (i, subject, body) =>
  [
    `From: Careers <careers${i}@example-co.test>`,
    `Subject: ${subject}`,
    `Date: Mon, ${i} Dec 2026 10:00:00 +0530`,
    `Message-ID: <synthetic-${i}@example.test>`,
    "Content-Type: text/html; charset=utf-8",
    "",
    `<p>${body}</p>`,
  ].join("\r\n");

test("a batch forwarded as attachments is read one email at a time", async () => {
  const parts = [
    eml(1, "Application received", "We have received your application for the Analyst role."),
    eml(2, "Interview invitation", "We would like to invite you for an interview."),
  ].map(
    (body, i) =>
      `--B\r\nContent-Type: message/rfc822\r\nContent-Disposition: attachment; filename="m${i}.eml"\r\n\r\n${body}\r\n`,
  );
  const raw = `From: Me <me@example.test>\r\nSubject: Fwd: 2 emails\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=B\r\n\r\n--B\r\nContent-Type: text/plain\r\n\r\nPast emails\r\n${parts.join("")}--B--\r\n`;
  const { email, attached } = await readEmail(raw);
  assert.equal(email.subject, "Fwd: 2 emails");
  assert.equal(attached.length, 2);
  assert.equal(attached[0].subject, "Application received");
  assert.match(attached[0].from, /careers1@example-co\.test/);
  assert.match(attached[1].text, /invite you for an interview/);
  assert.equal(classifyEmail(attached[1], now).kind, "interview");
});

test("a single email has no attached emails", async () => {
  const { email, attached } = await readEmail(
    eml(3, "Offer letter", "We are pleased to offer you the role."),
  );
  assert.equal(attached.length, 0);
  assert.equal(classifyEmail(email, now).kind, "offer");
});

test("ordinary mail is dropped even if all mail is forwarded", () => {
  const ignored = [
    email(
      "Shop <orders@shop.example.test>",
      "Your order is delayed",
      "Unfortunately your order will arrive late.",
    ),
    email(
      "Deals <deals@shop.example.test>",
      "Pleased to offer you 50% off",
      "We are pleased to offer you a discount. Sale ends Sunday.",
    ),
    email(
      "News <news@paper.example.test>",
      "Weekly newsletter",
      "Read our interview with the CEO and a case study on growth.",
    ),
    email("Bank <alerts@bank.example.test>", "Your OTP", "Your one-time password is 123456."),
    email("School <school@example.test>", "Assignment due", "Your assignment is due on Friday."),
    email(
      "Friend <friend@example.test>",
      "Congratulations!",
      "Congratulations on the new car! What a great offer you got.",
    ),
  ];
  for (const item of ignored) assert.equal(classifyEmail(item, now), null, item.subject);
});

test("job emails with ordinary words still count when they mention the application", () => {
  assert.equal(
    classifyEmail(
      email(
        "hr@example.in",
        "Update",
        "Unfortunately we will not proceed with your application for the Analyst role.",
      ),
      now,
    ).kind,
    "rejected",
  );
  assert.equal(
    classifyEmail(
      email(
        "hr@example.in",
        "Next step",
        "Please complete this case study as part of your candidacy.",
      ),
      now,
    ).kind,
    "assessment",
  );
});

test("common rejection, interview, assessment and offer wording is recognised", () => {
  const from = "Riya Menon <riya.menon@samplebank.example>";
  const cases = [
    [
      "rejected",
      "Update on your application",
      "We have decided to move forward with other candidates whose experience is a closer match.",
    ],
    [
      "rejected",
      "Your application",
      "After careful review, we have moved ahead with another candidate for this role.",
    ],
    [
      "rejected",
      "Application status",
      "We are sorry to inform you that your application was unsuccessful.",
    ],
    [
      "rejected",
      "Regarding your application",
      "We will not be proceeding with your candidature at this time.",
    ],
    [
      "rejected",
      "Your application",
      "Your profile does not match the requirements of the position.",
    ],
    [
      "rejected",
      "Thank you for your interest",
      "The position has been filled. We will keep your resume on file.",
    ],
    ["rejected", "Your candidature", "We have chosen to pursue other applicants for the role."],
    [
      "interview",
      "Next steps",
      "We would like to invite you for a telephonic interview. Please share your availability.",
    ],
    [
      "interview",
      "Your application",
      "Congratulations, you have been shortlisted for the next round.",
    ],
    [
      "interview",
      "Data Analyst role",
      "Can we set up a call to discuss the role? Please confirm your availability.",
    ],
    [
      "assessment",
      "Next steps for your application",
      "Please complete the assessment on TestGorilla within 3 days.",
    ],
    ["offer", "Offer of appointment", "We are pleased to extend an offer for the role of Analyst."],
  ];
  for (const [kind, subject, text] of cases)
    assert.equal(classifyEmail(email(from, subject, text), now)?.kind, kind, text);
  // The same words in ordinary mail stay out.
  for (const [subject, text] of [
    ["Your order", "Unfortunately your order is delayed. Sorry to inform you."],
    ["Weekend plans", "Can we set up a call to discuss the trip? Share your availability."],
    ["Shoe sizes", "That size was not a good fit, so I returned it."],
  ])
    assert.equal(classifyEmail(email("friend@gmail.com", subject, text), now), null, text);
});
