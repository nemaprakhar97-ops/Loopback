import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

// Realistic but entirely synthetic emails: every company, person and address is made up.
// Each sample says what Loopback should make of it, so wording changes can't quietly
// break a case that used to work.
const source = ts.transpileModule(
  await readFile(new URL("./email-import.ts", import.meta.url), "utf8"),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } },
).outputText;
const { classifyEmail, applyImport, matchProcess, newProcessFromImport } = await import(
  `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`
);
const now = new Date("2026-12-17T10:00:00Z");
const date = "Mon, 7 Dec 2026 10:00:00 +0530";
const SELF = "candidate@example.test";

// [expected kind or null, from, subject, text, extra checks]
const samples = [
  // Where each hiring system puts the role and the company
  [
    "applied",
    "Example AI Hiring Team <no-reply@ashbyhq.com>",
    "Thank You for Your Application",
    "Thank you for your application to Example AI. Your application is currently in queue for Deployment Analyst I (DA-1). We will contact you if you are shortlisted for the next steps.",
    { company: "Example AI", role: "Deployment Analyst I" },
  ],
  [
    "applied",
    "Example AI Hiring Team <no-reply@ashbyhq.com>",
    "Thank You for Your Application",
    "Thank you for your application to Example AI. Your application is currently in queue for Product & Strategy associate. We will contact you if you are shortlisted for the next steps.",
    { role: "Product & Strategy associate" },
  ],
  [
    "applied",
    "hirist.tech <info@hirist.tech>",
    "Application Successful: Sample Sleep - Senior Product Manager - Loans (4-9 yrs)",
    "Application Confirmed. Thank you for applying! Your profile has been shared with the recruiter.",
    { company: "Sample Sleep", role: "Senior Product Manager - Loans" },
  ],
  [
    "applied",
    "hirist.tech <info@hirist.tech>",
    "Application Successful: Associate Product Manager - Payments (2-3 yrs)",
    "Application Confirmed. Thank you for applying!",
    { company: "", role: "Associate Product Manager - Payments" },
  ],
  [
    "applied",
    "SampleConsultingGroup <enterprise@trm.brassring.com>",
    "Thank you for applying",
    "Thank you for your interest in Sample Consulting. We have received your application for the following job(s):Office Coordinator (11111BR).",
    { company: "Sample Consulting", role: "Office Coordinator" },
  ],
  [
    "applied",
    "Example Cards Careers <careers@examplecards.example>",
    "Thank you for applying to Associate-Digital Operations - 11111111",
    "Thank you for exploring new career opportunities with Example Cards! Your application for the position of Associate-Digital Operations has been received.",
    { company: "Example Cards", role: "Associate-Digital Operations" },
  ],
  [
    "applied",
    "Asha Verma <hello@klimb.io>",
    "[Sample Loans Pvt. Ltd.] Your application received for Senior Associate - Strategy",
    "We have received your application for the below mentioned job role.",
    { company: "Sample Loans", role: "Senior Associate - Strategy" },
  ],
  [
    "applied",
    "Example Commerce Pvt. Ltd. Hiring team <no-reply@kekamail.com>",
    "Application for Entrepreneur in Residence - Growth received, Thank you!",
    "Thank you for applying to Example Commerce Pvt. Ltd. for the role of Entrepreneur in Residence - Growth through our career portal.",
    { company: "Example Commerce", role: "Entrepreneur in Residence - Growth" },
  ],
  [
    "applied",
    "Demo Couriers <democouriers@myworkday.com>",
    "Thank you for your Application",
    "Thank you for your application for the following job: Business Strategist II - RC111111 We will be in touch.",
    { role: "Business Strategist II" },
  ],
  [
    "applied",
    "Example Bank <alerts@examplebank.example>",
    "Thank you for applying",
    "We've received your information for the position of Job Title: Associate Job Id: P-1111. Thank you for your application.",
    { role: "Associate" },
  ],
  [
    "applied",
    "Example Bank <careers@examplebank.example>",
    "Application received",
    "Thank you for applying for the Analyst role. Successful candidates go through a phone interview and a final interview.",
    { role: "Analyst" },
  ],
  [
    "interview",
    "Example Bank <careers@examplebank.example>",
    "Interview",
    "Thank you for applying for the Analyst role. We would like to schedule a phone interview. Please share your availability.",
    { role: "Analyst" },
  ],
  [
    "assessment",
    "Example Bank <noreply@examplebank.example>",
    "Please take a values-based assessment for Associate",
    "We would like you to take a values-based assessment as part of your application for the Associate role.",
    {},
  ],
  // Confirmations that explain what happens "if you are not selected" decide nothing yet
  [
    "applied",
    "Sample Pay <no-reply@hire.lever.co>",
    "Thank you for your application to Sample Pay",
    "We received your application for Product Manager. We will review it soon. If you are not selected for this position, keep an eye on our jobs page.",
    { company: "Sample Pay", role: "Product Manager" },
  ],
  [
    "applied",
    "Example AI <no-reply@ashbyhq.com>",
    "Thank You for Your Application",
    "Thank you for your application to Example AI. We will contact you if you are shortlisted\nfor the next steps.",
    { company: "Example AI" },
  ],
  [
    "applied",
    "Demo Partners <careers@demopartners.example>",
    "We have received your application for Manager - Strategy",
    "Our team will review it. We will be in touch if your profile is shortlisted for the next step. Only candidates selected for an interview will be contacted.",
    {},
  ],
  // Rejections after a thank-you, across line breaks and with curly quotes
  [
    "rejected",
    "Demo Partners <careers@demopartners.example>",
    "Update on your application for Manager - Strategy",
    "Thank you for your interest in the position of Manager - Strategy. After careful review we will not\nbe taking your application forward.",
    { role: "Manager - Strategy", automated: true },
  ],
  [
    "rejected",
    "Sample Bank Talent Acquisition <noreply@careers.samplebank.example>",
    "Your Application to Sample Bank",
    "Thank you for applying for the role of Associate (Job ID: 11111). We’re sorry, but we’re not taking you through to the next stage this time.",
    { role: "Associate" },
  ],
  [
    "rejected",
    "no-reply@us.greenhouse-mail.io",
    "Thank you for your interest in Example Pay",
    "Thank you for applying to the Senior Product Manager role at Example Pay. However your skill set and experience does not align with this particular role at the moment.",
    { company: "Example Pay", role: "Senior Product Manager" },
  ],
  [
    "rejected",
    "Example Shop <no-reply@hire.lever.co>",
    "Thanks for your interest in Example Shop",
    "Thank you for applying for the Program Manager position at Example Shop. Unfortunately, we have to inform you that it does not match the requirements we have for this role.",
    { role: "Program Manager" },
  ],
  [
    "rejected",
    "Do Not Reply <samplepay@myworkday.com>",
    "R0000001 Product Manager - Thanks for your interest",
    "After thoughtful consideration, we have decided\nnot to move forward with your application for this position.",
    { company: "Samplepay", portal: "Workday" },
  ],
  // A recruiter's name is never the company
  [
    "rejected",
    "Asha Verma <asha.verma@samplelend.example>",
    "Interview Update: Strategy role",
    "Thank you for taking part in our selection process. We regret to\ninform you that we will not be moving ahead with your candidacy.",
    { company: "Samplelend", person: "Asha Verma", automated: false },
  ],
  [
    "review",
    "Ravi Kumar <ravi.kumar@gmail.com>",
    "Re: Associate role",
    "Thank you for applying for the Associate role at Example IQ. We would like to take your application forward. Please send your notice period.",
    { company: "Example IQ", role: "Associate", automated: false },
  ],
  // Not applications: an unsent form, a survey and a bank card
  [
    null,
    "Example Cards Careers <careers@examplecards.example>",
    "Complete your application for Manager - Data",
    "We noticed that your application for the Manager - Data position is still incomplete.",
  ],
  [
    null,
    "Demo Electric <feedback@demoelectric.example>",
    "Please provide feedback on your application process with Demo Electric",
    "Recently you applied for a position with Demo Electric. We would love to hear about it.",
  ],
  [
    null,
    "Sample Bank <cards@samplebank.example>",
    "Credit card application received",
    "Thank you for your recent application for a Sample Bank Gold Credit Card. We have received your application.",
  ],
  // Roles without the template around them
  [
    "applied",
    "Example Market <no-reply@kekamail.com>",
    "Application received, thank you!",
    "Thank you for applying to Example Market for the role of Program Manager through our career portal.",
    { role: "Program Manager" },
  ],
  [
    "applied",
    "Example Group <jobs@examplegroup.example>",
    "Thank you for applying",
    "Your application for the position of Team Member - Strategy Office has been received by us.",
    { role: "Team Member - Strategy Office" },
  ],
  [
    "applied",
    "Example Research <notification@smartrecruiters.com>",
    "Thank you for applying to Example Research",
    "We have received your application for the position of Sr. Associate - Research and are reviewing it.",
    { role: "Sr Associate - Research" },
  ],

  // Acknowledgements from global hiring systems
  [
    "applied",
    "Sample Bank <samplebank@myworkday.com>",
    "Thank you for applying to Sample Bank",
    "Thank you for your application for the Credit Analyst position. Our team will review it.",
    { portal: "Workday", automated: true },
  ],
  [
    "applied",
    "Example Tech <no-reply@us.greenhouse-mail.io>",
    "Thanks for applying to Example Tech",
    "We have received your application for Product Analyst.",
    { portal: "Greenhouse", company: "Example Tech" },
  ],
  [
    "applied",
    "Demo Retail Careers <careers@demoretail.example>",
    "Application received – Store Operations Lead",
    "We have received your application. This is an automated message, please do not reply to this email.",
    { automated: true },
  ],
  [
    "applied",
    "Workable <noreply@workablemail.com>",
    "Your application to Sample Fintech",
    "Thanks for applying to Sample Fintech. Your application for Data Engineer was received.",
    { portal: "Workable" },
  ],
  [
    "applied",
    "LinkedIn <jobs-noreply@linkedin.com>",
    "Your application was sent to Example Cards",
    "Your application was sent to Example Cards. Senior Analyst.",
    { portal: "LinkedIn", company: "Example Cards" },
  ],
  [
    "applied",
    "Indeed Apply <indeedapply@indeed.com>",
    "Indeed Application: Risk Associate",
    "Your application has been submitted. The following items were sent to Example Finance.",
    { portal: "Indeed", role: "Risk Associate" },
  ],
  [
    "applied",
    "Naukri <info@naukri.com>",
    "You have applied to Business Analyst at Example Infotech",
    "You have applied to Business Analyst at Example Infotech. Recruiters will contact you.",
    { portal: "Naukri", company: "Example Infotech" },
  ],
  // Under review
  [
    "review",
    "Sample Bank <samplebank@myworkday.com>",
    "Update on your application",
    "Your application is currently under review by the hiring team.",
    {},
  ],
  [
    "review",
    "Talent Team <talent@exampletech.example>",
    "Your candidature",
    "We are still reviewing your profile and will get back to you shortly regarding the role.",
    {},
  ],
  // Interviews, including Indian ATS and recruiter mail
  [
    "interview",
    "Example Infotech <noreply@darwinbox.in>",
    "Interview scheduled: Business Analyst",
    "Your interview has been scheduled. Interview link: https://meet.example/abc",
    { portal: "Darwinbox" },
  ],
  [
    "interview",
    "Neha Kapoor <neha.kapoor@exampletech.example>",
    "Product Analyst - next steps",
    "Hi, you have been shortlisted for the technical round. Please share your availability for tomorrow.",
    { automated: false, person: "Neha Kapoor" },
  ],
  [
    "interview",
    "Arjun Rao <arjun.rao@samplefintech.example>",
    "Final round",
    "We would like to invite you for a final round with our director on Friday.",
    {},
  ],
  [
    "interview",
    "Hiring Team <hiring@demoretail.example>",
    "Selection update",
    "Congratulations! You have been selected for the next round of interviews.",
    {},
  ],
  // Reschedules beat "unfortunately"
  [
    "rescheduled",
    "Neha Kapoor <neha.kapoor@exampletech.example>",
    "Re: Interview tomorrow",
    "Unfortunately the panel is unavailable, so we need to reschedule your interview to Monday 3 pm.",
    {},
  ],
  [
    "rescheduled",
    "Example Bank Recruiting <recruiting@examplebank.example>",
    "Interview postponed",
    "Your HR round has been postponed. We will share a new slot for the interview soon.",
    {},
  ],
  // Tests
  [
    "assessment",
    "HackerRank <support@hackerrank.com>",
    "Sample Fintech invites you to a coding test",
    "Please complete the test within 72 hours for the Data Engineer role.",
    { portal: "HackerRank" },
  ],
  [
    "assessment",
    "Mercer Mettl <noreply@mettl.com>",
    "Online assessment for Example Bank",
    "Your online assessment is ready. Use the link to begin.",
    {},
  ],
  // On hold
  [
    "hold",
    "Talent Team <talent@exampletech.example>",
    "Update on your application",
    "The position has been put on hold for now due to budget review. We will reach out if hiring resumes.",
    {},
  ],
  [
    "hold",
    "Riya Menon <riya.menon@samplebank.example>",
    "Analyst role",
    "We have a hiring freeze this quarter, so the process for the analyst role is paused.",
    {},
  ],
  // Rejections at every stage, automatic and personal
  [
    "rejected",
    "Example Tech <no-reply@hire.lever.co>",
    "Your application to Example Tech",
    "Thank you for applying. Unfortunately, we have decided to move forward with other candidates.",
    { automated: true, portal: "Lever" },
  ],
  [
    "rejected",
    "Sample Bank <samplebank@myworkday.com>",
    "Your application",
    "After careful review, your profile does not match the requirements for this role.",
    { automated: true },
  ],
  [
    "rejected",
    "Neha Kapoor <neha.kapoor@exampletech.example>",
    "Feedback from your interview",
    "Thank you for your time on Tuesday. After discussing with the panel, we will not be moving forward with your candidature. The team felt another candidate was a closer match.",
    { automated: false },
  ],
  [
    "rejected",
    "Example Bank HR <hr@examplebank.example>",
    "Regarding your offer",
    "We regret to inform you that the offer has been rescinded due to a change in business needs.",
    {},
  ],
  [
    "rejected",
    "Example Infotech <noreply@keka.com>",
    "Application status",
    "The position has been filled. We will keep your resume on file for future openings.",
    { portal: "Keka" },
  ],
  // Offers
  [
    "offer",
    "Example Infotech <noreply@keka.com>",
    "Offer letter – Business Analyst",
    "We are pleased to extend an offer for the role. Please find your offer letter attached.",
    {},
  ],
  [
    "offer",
    "Riya Menon <riya.menon@samplebank.example>",
    "Welcome aboard",
    "Congratulations! You have been selected for the role of Credit Analyst. Your date of joining is 5 January.",
    {},
  ],
  // Withdrawn, confirmed by the company
  [
    "withdrawn",
    "Sample Bank <samplebank@myworkday.com>",
    "Application withdrawn",
    "We confirm that your application has been withdrawn as requested.",
    {},
  ],
  // Agencies
  [
    "outreach",
    "Karan Shah <karan@talentbridge.example>",
    "Opportunity with our client",
    "Hi, I came across your profile on Naukri. On behalf of our client, Example Bank, we are hiring a Risk Manager. Please share your updated CV, current CTC and notice period.",
    { agency: "Talentbridge", company: "Example Bank" },
  ],
  [
    "outreach",
    "Pooja | Bright Search Consultants <pooja.recruits@gmail.com>",
    "Job opening - Senior Analyst",
    "Greetings from Bright Search Consultants. Our client, a leading MNC, has an exciting opportunity for a Senior Analyst. Are you open to exploring this role?",
    { agency: "Bright Search Consultants", company: "Client of Bright Search Consultants" },
  ],
  [
    "interview",
    "Karan Shah <karan@talentbridge.example>",
    "Re: Opportunity with our client",
    "Good news: our client Example Bank would like to schedule an interview with you on Thursday.\n\nOn Mon, 7 Dec 2026, Candidate wrote:\n> Please find my CV attached.",
    { agency: "Talentbridge", company: "Example Bank" },
  ],
  // Thread replies: only the newest message counts
  [
    "rejected",
    "Neha Kapoor <neha.kapoor@exampletech.example>",
    "RE: Interview invitation - Product Analyst",
    "Thank you for meeting us. We have decided not to proceed further with your application.\n\n-----Original Message-----\nFrom: Neha Kapoor\nSent: Monday\nWe would like to invite you for an interview.",
    {},
  ],
  [
    "interview",
    "Arjun Rao <arjun.rao@samplefintech.example>",
    "Re: Your application",
    "Thanks for applying! Could we set up an interview call this week? Let me know your availability.\n\nOn Tue, 8 Dec 2026 at 10:00, Candidate <candidate@example.test> wrote:\n> Thank you for your interest. Unfortunately I missed your call.",
    {},
  ],
  // Ordinary mail stays out
  [
    null,
    "Naukri <jobs@naukri.com>",
    "Jobs for you: 25 new Business Analyst jobs",
    "Recommended jobs matching your profile. Apply now.",
    {},
  ],
  [
    null,
    "LinkedIn <jobalerts-noreply@linkedin.com>",
    "Example Bank is hiring",
    "Jobs you may be interested in. Similar jobs.",
    {},
  ],
  [
    null,
    "Shop <orders@shop.example>",
    "Your order is on hold",
    "Unfortunately your order has been put on hold due to a payment issue.",
    {},
  ],
  [
    null,
    "Friend <friend@gmail.com>",
    "Dinner",
    "Need to reschedule dinner, sorry! Postponed to Sunday.",
    {},
  ],
  [
    null,
    "Bank <alerts@bank.example>",
    "OTP for your transaction",
    "Your one-time password is 123456. Do not share it.",
    {},
  ],
  [
    null,
    "Events <events@example.org>",
    "Webinar postponed",
    "Our webinar on careers has been postponed to next week.",
    {},
  ],
  [
    null,
    "Colleague <colleague@samplecorp.example>",
    "Meeting moved",
    "Can we schedule a call to discuss the budget? Share your availability.",
    {},
  ],
];

test("realistic sample emails are read correctly", () => {
  let checked = 0;
  for (const [kind, from, subject, text, expect] of samples) {
    const draft = classifyEmail({ from, subject, text, date }, now, SELF);
    assert.equal(draft?.kind ?? null, kind, `${subject} → ${draft?.kind}`);
    for (const [key, value] of Object.entries(expect || {}))
      assert.equal(draft[key], value, `${subject}: ${key}`);
    checked++;
  }
  assert.ok(checked >= 35);
});

test("emails the user sent: applying and withdrawing", () => {
  const to = "Neha Kapoor <neha.kapoor@exampletech.example>";
  const applied = classifyEmail(
    {
      from: `Candidate <${SELF}>`,
      to,
      subject: "Application for Product Analyst",
      text: "I am writing to apply for the Product Analyst role at Example Tech. Please find attached my CV.",
      date,
      hasCv: true,
    },
    now,
    SELF,
  );
  assert.equal(applied.kind, "applied");
  assert.equal(applied.outgoing, true);
  const withdrew = classifyEmail(
    {
      from: `Candidate <${SELF}>`,
      to,
      subject: "Re: Product Analyst",
      text: "Thank you for the opportunity. I have accepted another offer, so I would like to withdraw my application.",
      date,
    },
    now,
    SELF,
  );
  assert.equal(withdrew.kind, "withdrawn");
  assert.equal(withdrew.outgoing, true);
  // Anything else the user wrote is ignored.
  assert.equal(
    classifyEmail(
      {
        from: `Candidate <${SELF}>`,
        to,
        subject: "Re: Product Analyst",
        text: "Thanks, Tuesday works for me.",
        date,
      },
      now,
      SELF,
    ),
    null,
  );
});

test("each status moves the tracker the right way", () => {
  const draft = (kind, extra = {}) => ({
    kind,
    company: "Example Tech",
    role: "Product Analyst",
    portal: "",
    date: "2026-12-10",
    senderDomain: "exampletech.example",
    subject: "",
    ...extra,
  });
  const start = newProcessFromImport({ ...draft("applied"), date: "2026-12-01" });
  assert.equal(start.stage, "Applied");
  const reviewed = applyImport(start, draft("review"));
  assert.equal(reviewed.stage, "Applied");
  const held = applyImport(applyImport(start, draft("interview")), draft("hold"));
  assert.equal(held.stage, "Interviewing");
  assert.equal(held.result, "On hold");
  assert.equal(applyImport(start, draft("rescheduled")).stage, "Interviewing");
  assert.equal(applyImport(start, draft("withdrawn")).stage, "Withdrawn");
  // Outreach starts a process but never moves one backwards.
  const outreach = newProcessFromImport(draft("outreach", { agency: "Talentbridge" }));
  assert.equal(outreach.stage, "Screening");
  assert.equal(outreach.agency, "Talentbridge");
  assert.equal(
    applyImport(applyImport(start, draft("interview")), draft("outreach")).stage,
    "Interviewing",
  );
  // A rejection after an offer (rescinded) closes it; a late interview email doesn't reopen it.
  const rescinded = applyImport(applyImport(start, draft("offer")), draft("rejected"));
  assert.equal(rescinded.stage, "Rejected");
  assert.equal(applyImport(rescinded, draft("interview")).stage, "Rejected");
});

test("a reply about one job never closes a different job at the same company", () => {
  const record = (id, role) => ({ id, company: "Example Pay", role, stage: "Applied", events: [] });
  const reply = (role) => ({ kind: "rejected", company: "Example Pay", role });
  const strategy = record("a", "Senior Associate - Corporate Strategy");
  const product = record("b", "Senior Product Manager");
  assert.equal(matchProcess([strategy, product], reply("Senior Product Manager")).id, "b");
  assert.equal(matchProcess([strategy], reply("Senior Product Manager")), undefined);
  assert.equal(matchProcess([product], reply("Senior Product Manager, Payments")).id, "b");
  assert.equal(matchProcess([strategy], reply("")).id, "a", "an unnamed role still matches");
});
