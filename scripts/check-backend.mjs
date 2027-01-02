import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import ts from "typescript";
import { createHash } from "node:crypto";

// Exercise the actual API implementation against SQLite using the D1 contract.
// Runtime-only outputs and all synthetic test data stay outside source control.
const root = process.cwd();
const generated = resolve(root, "work/backend-check");
await mkdir(resolve(generated, "backend"), { recursive: true });
for (const [input, output] of [
  ["lib/types.ts", "types.mjs"],
  ["lib/backend/validation.ts", "backend/validation.mjs"],
  ["lib/auth.ts", "auth.mjs"],
  ["lib/levels.ts", "levels.mjs"],
  ["lib/ratings.ts", "ratings.mjs"],
  ["lib/server.ts", "server.mjs"],
  ["lib/email-import.ts", "email-import.mjs"],
  ["lib/imports.ts", "imports.mjs"],
  ["lib/mail-parse.ts", "mail-parse.mjs"],
  ["lib/tracker.ts", "tracker.mjs"],
  ["lib/groups.ts", "groups.mjs"],
  ["lib/response-times.ts", "response-times.mjs"],
  ["lib/response-sharing.ts", "response-sharing.mjs"],
  ["lib/voice.ts", "voice.mjs"],
  ["lib/voice-api.ts", "voice-api.mjs"],
]) {
  const source = await readFile(resolve(root, input), "utf8");
  let code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  code = code.replace(
    /import\s*\{\s*env\s*\}\s*from\s*["']cloudflare:workers["'];?/,
    "const env = globalThis.__loopbackTestEnv;",
  );
  code = code.replace(
    /from (["'])(\.\.?\/[^"']+)\1/g,
    (_, quote, specifier) => `from ${quote}${specifier}.mjs${quote}`,
  );
  await writeFile(resolve(generated, output), code);
}

const sqlite = new DatabaseSync(":memory:");
for (const name of (await readdir(resolve(root, "drizzle")))
  .filter((name) => name.endsWith(".sql"))
  .sort()) {
  const sql = await readFile(resolve(root, "drizzle", name), "utf8");
  for (const statement of sql.split("--> statement-breakpoint").filter((value) => value.trim()))
    sqlite.exec(statement);
}
function prepared(sql, args = []) {
  return {
    bind(...values) {
      return prepared(sql, values);
    },
    async first() {
      return sqlite.prepare(sql).get(...args) ?? null;
    },
    async all() {
      return { results: sqlite.prepare(sql).all(...args), success: true };
    },
    async run() {
      const result = sqlite.prepare(sql).run(...args);
      return { success: true, meta: { changes: result.changes } };
    },
  };
}
const database = {
  prepare: prepared,
  async batch(statements) {
    sqlite.exec("BEGIN");
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  },
};
globalThis.__loopbackTestEnv = { DB: database, MODERATOR_EMAILS: "moderator@example.test" };
const server = await import(
  new URL(`file:///${resolve(generated, "server.mjs").replaceAll("\\", "/")}`)
);
const imports = await import(
  new URL(`file:///${resolve(generated, "imports.mjs").replaceAll("\\", "/")}`)
);
// Synthetic identities sign in the same way real users do: a session row plus a cookie.
const sessionTokens = new Map();
function sessionCookie(identity, email) {
  const key = identity + "|" + email;
  if (!sessionTokens.has(key)) {
    const token = "synthetic-session-" + sessionTokens.size + "-" + identity;
    const now = new Date().toISOString();
    const later = new Date(Date.now() + 86400000).toISOString();
    sqlite
      .prepare(
        "INSERT INTO users (id, email, name, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET email = excluded.email",
      )
      .run(`synthetic-user-${identity}`, email, `Test ${identity}`, now, now);
    sqlite
      .prepare(
        "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
      )
      .run(
        createHash("sha256").update(token).digest("hex"),
        `synthetic-user-${identity}`,
        now,
        later,
      );
    sessionTokens.set(key, token);
  }
  return "__Host-loopback_session=" + sessionTokens.get(key);
}
function request(path, method = "GET", data, identity = "a", options = {}) {
  const headers = new Headers({ ...options.headers });
  if (identity) {
    const email =
      options.email ?? (identity === "mod" ? "moderator@example.test" : `${identity}@example.test`);
    headers.set("Cookie", sessionCookie(identity, email));
  }
  if (data !== undefined) headers.set("Content-Type", "application/json");
  return new Request(`https://loopback.example.test${path}`, {
    method,
    headers,
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  });
}
let checks = 0;
async function call(name, req, id, status = 200) {
  const response = await server.api(() => server[name](req, ...(id ? [id] : [])));
  assert.equal(response.status, status, `${name} response: ${await response.clone().text()}`);
  checks++;
  assert.match(response.headers.get("Cache-Control"), /no-store/);
  checks++;
  return response.json();
}
const entry = {
  company: "Synthetic hiring team",
  role: "Product analyst",
  stage: "Interviewing",
  coordinator: "Synthetic coordinator",
  linkedinUrl: "https://in.linkedin.com/in/synthetic-contact/?tracking=example#section",
  agency: "Synthetic agency",
  channel: "WhatsApp",
  appliedDate: "2026-12-01",
  lastContact: "2026-12-05",
  nextUpdate: "2026-12-09",
  notes: "PRIVATE-NOTE-MARKER",
  events: [
    {
      id: "test-event-001",
      date: "2026-12-05",
      title: "Interview completed",
      detail: "PRIVATE-TIMELINE-MARKER",
    },
  ],
};
await call("listProcesses", request("/api/processes", "GET", undefined, null), undefined, 401);
await call("createProcess", request("/api/processes", "POST", entry, null), undefined, 401);
await call(
  "createProcess",
  request("/api/processes", "POST", entry, "a", {
    headers: { Origin: "https://hostile.example.test" },
  }),
  undefined,
  403,
);
await call(
  "createProcess",
  request("/api/processes", "POST", { ...entry, linkedinUrl: "javascript:alert(1)" }),
  undefined,
  400,
);
await call(
  "createProcess",
  request("/api/processes", "POST", {
    ...entry,
    linkedinUrl: "https://linkedin.com.hostile.test/in/a",
  }),
  undefined,
  400,
);
await call(
  "createProcess",
  request("/api/processes", "POST", { ...entry, appliedDate: "2026-02-30" }),
  undefined,
  400,
);
await call(
  "createProcess",
  request("/api/processes", "POST", { ...entry, isDemo: true }),
  undefined,
  400,
);
const { process: interviewRecord } = await call(
  "createProcess",
  request("/api/processes", "POST", entry),
  undefined,
  201,
);
assert.equal(interviewRecord.linkedinUrl, "https://www.linkedin.com/in/synthetic-contact");
checks++;
const patchTime = {
  source: "Naukri",
  timeLog: [{ date: "2026-01-01", activity: "Preparation", minutes: 75 }],
  interviewed: true,
};
await call("updateProcess", request("/api/processes", "PATCH", patchTime), interviewRecord.id);
await call(
  "updateProcess",
  request("/api/processes", "PATCH", { timeLog: [{ minutes: -1 }] }),
  interviewRecord.id,
  400,
);
const a = await call("listProcesses", request("/api/processes"));
const b = await call("listProcesses", request("/api/processes", "GET", undefined, "b"));
assert.equal(a.processes[0].timeLog[0].minutes, 75);
assert.equal(a.processes[0].source, "Naukri");
assert.equal(a.processes.length, 1);
assert.equal(b.processes.length, 0);
assert.deepEqual(a.reviewed, []);
checks += 3;
await call(
  "updateProcess",
  request(`/api/processes/${interviewRecord.id}`, "PATCH", { notes: "intrusion" }, "b"),
  interviewRecord.id,
  404,
);
await call(
  "deleteProcess",
  request(`/api/processes/${interviewRecord.id}`, "DELETE", undefined, "b"),
  interviewRecord.id,
  404,
);

const reviewDraft = {
  processId: interviewRecord.id,
  rating: 4,
  promised: "yes",
  onTime: "yes",
  closure: "ongoing",
  feedback: "Generic",
  informed: "Yes",
  followup: "No",
  title: "PRIVATE-HEADLINE-MARKER",
  comment: "PRIVATE-COMMENT-MARKER, words an old page might still send.",
  period: "December 2026",
  company: "FORGED-COMPANY",
  evidence: "Verified",
  isDemo: false,
};
await call("createReview", request("/api/reviews", "POST", reviewDraft, "b"), undefined, 404);
await call(
  "createReview",
  request("/api/reviews", "POST", { ...reviewDraft, rating: 9 }),
  undefined,
  400,
);
const { review } = await call(
  "createReview",
  request("/api/reviews", "POST", reviewDraft),
  undefined,
  201,
);
assert.equal(review.company, entry.company);
assert.equal(review.evidence, "Self-reported");
checks += 2;
await call("createReview", request("/api/reviews", "POST", reviewDraft), undefined, 409);
// The tracker learns which of its own entries are reviewed, and nobody else's.
for (const [actor, expected] of [
  ["a", [interviewRecord.id]],
  ["b", []],
  ["mod", []],
]) {
  const own = await call("listProcesses", request("/api/processes", "GET", undefined, actor));
  assert.deepEqual(own.reviewed, expected);
  checks++;
}
// Ratings are open to everyone. What the candidate wrote reaches nobody, stored or sent.
assert.equal(
  sqlite.prepare("SELECT COUNT(*) n FROM reviews WHERE payload LIKE '%PRIVATE-%'").get().n,
  0,
);
checks++;
{
  const visitor = await call("listReviews", request("/api/reviews", "GET", undefined, null));
  assert.equal(visitor.unlocked, false);
  assert.equal(visitor.reviews.length, 1);
  assert.equal(visitor.reviews[0].mine, false);
  assert.equal(visitor.reviews[0].processId, "");
  assert.equal(visitor.reviews[0].informed, "Yes");
  assert.equal(visitor.reviews[0].followup, "No");
  for (const actor of ["b", "mod"]) {
    const member = await call("listReviews", request("/api/reviews", "GET", undefined, actor));
    assert.equal(member.unlocked, true);
    assert.equal(member.reviews.length, 1);
    assert.deepEqual(member.reviews[0], visitor.reviews[0]);
  }
  checks += 13;
}
const other = await call(
  "createProcess",
  request("/api/processes", "POST", entry, "b"),
  undefined,
  201,
);
assert.equal(
  (await call("listReviews", request("/api/reviews", "GET", undefined, "b"))).unlocked,
  true,
);
await call(
  "createReview",
  request("/api/reviews", "POST", { ...reviewDraft, processId: other.process.id }, "b"),
  undefined,
  201,
);
const publicResult = await call("listReviews", request("/api/reviews", "GET", undefined, "b"));
publicResult.reviews = publicResult.reviews.filter((x) => !x.mine);
const publicText = JSON.stringify(publicResult);
for (const marker of [
  "PRIVATE-NOTE-MARKER",
  "PRIVATE-HEADLINE-MARKER",
  "PRIVATE-COMMENT-MARKER",
  "PRIVATE-TIMELINE-MARKER",
  "synthetic-user-a",
  "a@example.test",
  "FORGED-COMPANY",
  "Naukri",
  "Preparation",
]) {
  assert.ok(!publicText.includes(marker), `Public records leaked ${marker}`);
  checks++;
}
assert.equal(publicResult.reviews[0].processId, "");
assert.equal(publicResult.reviews[0].mine, false);
checks += 2;
await call(
  "updateProcess",
  request(`/api/processes/${interviewRecord.id}`, "PATCH", {
    coordinator: "New private coordinator",
  }),
  interviewRecord.id,
);
// Launch phase: a named recruiter shows from the first shared review (lib/levels.test.mjs covers
// the higher minimum that comes back later).
const snapshotForOthers = await call("listReviews", request("/api/reviews", "GET", undefined, "b"));
const othersView = snapshotForOthers.reviews.filter((x) => !x.mine)[0];
assert.equal(othersView.coordinator, entry.coordinator);
assert.equal(othersView.linkedinUrl, "https://www.linkedin.com/in/synthetic-contact");
assert.equal(othersView.namesHidden, undefined);
assert.equal(snapshotForOthers.namedMinimum, 1);
checks += 4;
// The author always sees their own snapshot in full, unaffected by later journal edits.
const snapshot = await call("listReviews", request("/api/reviews"));
assert.equal(snapshot.reviews.filter((x) => x.mine)[0].coordinator, entry.coordinator);
checks++;
await call(
  "updateReview",
  request(`/api/reviews/${review.id}`, "PATCH", { informed: "No" }, "b"),
  review.id,
  404,
);
await call(
  "deleteReview",
  request(`/api/reviews/${review.id}`, "DELETE", undefined, "b"),
  review.id,
  404,
);
await call(
  "updateReview",
  request(`/api/reviews/${review.id}`, "PATCH", {
    informed: "No",
  }),
  review.id,
);
const refreshed = await call("listReviews", request("/api/reviews"));
assert.equal(refreshed.reviews.filter((x) => x.mine)[0].coordinator, "New private coordinator");
checks++;

// A review saved before ratings-only sharing keeps its words out of every feed.
{
  sqlite
    .prepare(
      "UPDATE reviews SET payload = json_set(payload, '$.title', 'PRIVATE-OLD-TITLE', '$.comment', 'PRIVATE-OLD-WORDS') WHERE id = ?",
    )
    .run(review.id);
  for (const actor of [null, "a", "b", "mod"]) {
    const feed = JSON.stringify(
      await call("listReviews", request("/api/reviews", "GET", undefined, actor)),
    );
    assert.ok(!feed.includes("PRIVATE-OLD"), `Old words reached ${actor}`);
    checks++;
  }
  const visitor = await call("listReviews", request("/api/reviews", "GET", undefined, null));
  assert.equal(visitor.reviews.length, 2);
  assert.ok(visitor.reviews.every((r) => r.rating === reviewDraft.rating));
  assert.ok(visitor.reviews.every((r) => r.closure === reviewDraft.closure));
  // Visitors see who a review is about, never who wrote it.
  assert.ok(visitor.reviews.every((r) => r.coordinator !== "" && !r.namesHidden));
  const visitorText = JSON.stringify(visitor);
  for (const marker of [
    "PRIVATE-NOTE-MARKER",
    "PRIVATE-TIMELINE-MARKER",
    "synthetic-user",
    "@example.test",
  ])
    assert.ok(!visitorText.includes(marker), `Visitor feed leaked ${marker}`);
  checks += 12;
}
await call("deleteProcess", request("/api/processes", "DELETE", undefined, "b"), other.process.id);
assert.equal(
  (await call("listReviews", request("/api/reviews", "GET", undefined, "b"))).unlocked,
  true,
);
await call(
  "createReport",
  request(
    "/api/reports",
    "POST",
    { reviewId: review.id, reason: "Synthetic report requiring moderator inspection." },
    "b",
  ),
  undefined,
  201,
);
const ownReports = await call("listReports", request("/api/reports", "GET", undefined, "b"));
assert.equal(ownReports.reports.length, 1);
checks++;
assert.equal(
  (await server.session(request("/api/session", "GET", undefined, "mod"))).isModerator,
  true,
);
checks++;
assert.notEqual((await server.session(request("/api/session"))).isModerator, true);
checks++;
// Remaining moderator behavior is checked only when the implementation exports it.
if (server.resolveReport) {
  const reports = await call("listReports", request("/api/reports", "GET", undefined, "mod"));
  const reportId = reports.reports[0].id;
  await call(
    "resolveReport",
    request(`/api/reports/${reportId}`, "PATCH", { action: "hide" }, "b"),
    reportId,
    403,
  );
  await call(
    "resolveReport",
    request(`/api/reports/${reportId}`, "PATCH", { action: "hide" }, "mod"),
    reportId,
  );
  const hidden = await call("listReviews", request("/api/reviews", "GET", undefined, null));
  assert.equal(hidden.reviews.length, 0);
  // A review hidden by a moderator still counts, so its owner is not asked again.
  const own = await call("listProcesses", request("/api/processes"));
  assert.deepEqual(own.reviewed, [interviewRecord.id]);
  checks += 2;
}
await call(
  "deleteProcess",
  request(`/api/processes/${interviewRecord.id}`, "DELETE"),
  interviewRecord.id,
);
const clean = await call("listProcesses", request("/api/processes"));
assert.equal(clean.processes.length, 0);
checks++;
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM reviews").get().n, 0);
checks++;
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM reports").get().n, 0);
checks++;
const m = (actor, data, status = 200) =>
  call("managers", request("/api/managers", data ? "POST" : "GET", data, actor), undefined, status);
const entryM = {
  name: "Test Lead",
  company: "Test Employer",
  direct: true,
  vote: "Mixed",
  note: "Provided clear objectives each week.",
  clarity: "Usually",
  feedback: "Sometimes",
  autonomy: "Unsure",
  workload: "Rarely",
};
await m(null, entryM, 401);
await m("a", { ...entryM, direct: false }, 400);
const managerActors = ["a", "b", "c", "e", "f"];
for (const actor of managerActors) await m(actor, entryM);
await m("a", entryM, 409);
const second = request("/api/managers", "POST", entryM, "alias", { email: "A@example.test" });
await call("managers", second, undefined, 409);
const queue = (await m("mod")).queue;
assert.equal(queue.length, 5);
assert.ok(queue.every((r) => r.similar));
await m("b", { action: "approve", id: queue[0].id }, 403);
for (const [i, item] of queue.entries()) {
  assert.equal((await m(null)).reviews.length, 0);
  await m("mod", { action: "approve", id: item.id });
  // Launch phase: contributors see each review once approved; pending ones never show.
  const author = managerActors[0];
  const seen = await m(author);
  if (seen.unlocked) assert.equal(seen.reviews.length, i + 1);
}
assert.equal((await m(null)).reviews.length, 0);
assert.equal((await m("a")).mine.length, 1);
// An approved manager review is a genuine contribution, so it unlocks manager reviews too.
assert.equal((await m("a")).unlocked, true);
assert.equal((await m("a")).reviews.length, 5);
// The written example is for its author and the moderator only.
assert.ok((await m("a")).reviews.every((r) => !("note" in r)));
assert.equal((await m("a")).mine[0].note, entryM.note);
checks += 2;
checks += 2;
const contributor = await call(
  "createProcess",
  request("/api/processes", "POST", entry, "d"),
  undefined,
  201,
);
const shared = await call(
  "createReview",
  request("/api/reviews", "POST", { ...reviewDraft, processId: contributor.process.id }, "d"),
  undefined,
  201,
);
const pub = await m("d");
assert.equal(pub.reviews.length, 5);
assert.ok(!JSON.stringify(pub).includes("synthetic-user"));
assert.equal(pub.queue.length, 0);
await m("a", { action: "remove", id: (await m("a")).mine[0].id });
assert.equal((await m(null)).reviews.length, 0);
assert.equal((await m("d")).reviews.length, 4);
await call("deleteReview", request("/api/reviews", "DELETE", undefined, "d"), shared.review.id);
assert.equal((await m("d")).unlocked, false);
const sendBeta = (actor, payload, method = "POST", status = 200) =>
  call("beta", request("/api/beta", method, payload, actor), undefined, status);
const browser = crypto.randomUUID(),
  hit = { browser, feature: "journal" };
await sendBeta(null, undefined, "GET", 401);
await sendBeta("a", undefined, "GET", 403);
await sendBeta(null, { ...hit, feature: "private data" }, "POST", 400);
await sendBeta(null, hit);
await sendBeta("a", hit);
await sendBeta("mod", hit);
await sendBeta("a", { ...hit, feature: "analytics" });
await sendBeta(null, { ...hit, kind: "Idea", message: "Synthetic feedback" }, "POST", 201);
const stats = await sendBeta("mod", undefined, "GET");
assert.equal(stats.totals.browsers, 1);
assert.equal(stats.totals.accounts, 1);
assert.equal(stats.features[0].hits, 2);
assert.equal(stats.feedback.length, 1);
assert.ok(!JSON.stringify(stats).includes(browser));
assert.ok(!JSON.stringify(stats).includes("synthetic-user"));
const mark = { id: stats.feedback[0].id, done: true };
await sendBeta("a", mark, "PATCH", 403);
await sendBeta("mod", mark, "PATCH");
assert.equal((await sendBeta("mod", undefined, "GET")).inventory.open, 0);
// Sign-up prompt funnel events are accepted from signed-out visitors.
for (const feature of ["signup_prompt_shown", "signup_clicked", "signup_dismissed"])
  await sendBeta(null, { browser: crypto.randomUUID(), feature });
checks += 7;
{
  const first = {
    kind: "Technical",
    minutes: 40,
    result: "Qualified",
    feedback: "Actionable",
    people: [{ name: "Synthetic A", conduct: "Respectful", balance: "Flexible hours", rating: 5 }],
  };
  const second = {
    ...first,
    kind: "Panel",
    minutes: 70,
    result: "No response",
    feedback: "Requested, no reply",
    people: [
      { ...first.people[0], name: "Synthetic B", rating: 2 },
      { ...first.people[0], name: "Synthetic C", rating: 3 },
    ],
  };
  const entry8 = {
    ...entry,
    rounds: [first, second],
    hrRating: 1,
    extraMinutes: 80,
    elapsedDays: 16,
    result: "No response",
    quality: "Requested, no reply",
  };
  const save8 = await call(
    "createProcess",
    request("/api/processes", "POST", entry8, "rounds"),
    undefined,
    201,
  );
  const record8 = save8.process;
  assert.equal(record8.rounds.length, 2);
  assert.equal(record8.rounds[1].people[1].rating, 3);
  assert.equal(record8.hrRating, 1);
  const { estimate } = await import(
    new URL(
      "./types.mjs",
      new URL("file:///" + resolve(generated, "server.mjs").replaceAll("\\", "/")),
    )
  );
  assert.equal(estimate(record8), 190);
  for (const change of [
    { hrRating: 6 },
    { rounds: [{ ...first, minutes: -1 }] },
    { rounds: [{ ...second, people: [{ ...first.people[0], rating: 8 }] }] },
    { elapsedDays: 2.5 },
  ]) {
    await call(
      "createProcess",
      request("/api/processes", "POST", { ...entry8, ...change }, "rounds"),
      undefined,
      400,
    );
  }
  const newDraft = { ...reviewDraft, processId: record8.id, feedback: "Disputed", rating: 1 };
  const privateOnly = (
    await call("createReview", request("/api/reviews", "POST", newDraft, "rounds"), undefined, 201)
  ).review;
  assert.equal(privateOnly.rounds.length, 0);
  const shared8 = (
    await call(
      "updateReview",
      request("/api/reviews", "PATCH", { ...newDraft, shareRounds: true }, "rounds"),
      privateOnly.id,
    )
  ).review;
  assert.equal(shared8.rounds[0].people[0].rating, 5);
  assert.equal(shared8.rounds[1].result, "No response");
  assert.equal(shared8.rounds[0].minutes, 0);
  assert.equal(shared8.elapsedDays, undefined);
  assert.equal(shared8.extraMinutes, undefined);
  await call("deleteProcess", request("/api/processes", "DELETE", undefined, "rounds"), record8.id);
  const quick8 = await call(
    "createProcess",
    request("/api/processes", "POST", { ...entry8, quick: true, rounds: [] }, "quick"),
    undefined,
    201,
  );
  assert.equal(quick8.process.quick, true);
  assert.equal(estimate(quick8.process), 80);
  await m("culture", {
    ...entryM,
    company: "New team",
    advocacy: "Rarely",
    respect: "Sometimes",
    boundaries: "Usually",
  });
  assert.deepEqual((await m("culture")).mine[0].traits.slice(4), [
    "Rarely",
    "Sometimes",
    "Usually",
  ]);
  checks += 13;
}

// Review levels, launch phase: company scores and named people appear from the first review.
{
  const company = "Threshold Labs";
  const process = {
    ...entry,
    company,
    coordinator: "Threshold Recruiter",
    linkedinUrl: "",
    agency: "",
    stage: "No reply",
    rounds: [
      {
        kind: "Technical",
        result: "No response",
        feedback: "Requested, no reply",
        minutes: 45,
        people: [
          {
            name: "Threshold Interviewer",
            rating: 2,
            conduct: "Dismissive",
            balance: "Late hours expected",
          },
        ],
      },
    ],
  };
  const reviewers = ["t1", "t2", "t3", "t4", "t5"];
  const before = await call("companies", request("/api/companies", "GET", undefined, null));
  assert.ok(!before.companies.some((c) => c.company === company));
  checks++;
  for (const [i, actor] of reviewers.entries()) {
    const created = await call(
      "createProcess",
      request("/api/processes", "POST", process, actor),
      undefined,
      201,
    );
    await call(
      "createReview",
      request(
        "/api/reviews",
        "POST",
        {
          ...reviewDraft,
          processId: created.process.id,
          closure: "no",
          shareRounds: true,
          rating: 2,
        },
        actor,
      ),
      undefined,
      201,
    );
    const feed = await call("listReviews", request("/api/reviews", "GET", undefined, "b"));
    const other = feed.reviews.find((r) => r.company === company && !r.mine);
    assert.equal(other.coordinator, "Threshold Recruiter");
    assert.equal(other.rounds[0].people[0].name, "Threshold Interviewer");
    assert.equal(Boolean(other.namesHidden), false);
    checks += 3;
    // The company aggregate is public from the first contributor.
    const pub = await call("companies", request("/api/companies", "GET", undefined, null));
    const stats = pub.companies.find((c) => c.company === company);
    assert.ok(stats);
    checks++;
    if (stats) {
      assert.equal(stats.contributors, i + 1);
      assert.equal(stats.silenceRate, 1);
      assert.equal(stats.decisionRate, 0);
      const text = JSON.stringify(pub);
      for (const leak of [
        "Threshold Recruiter",
        "Threshold Interviewer",
        "synthetic-user",
        "@example.test",
      ])
        assert.ok(!text.includes(leak), "company scores leaked " + leak);
      checks += 7;
    }
  }
  // Two reviews of one person by the same account still count as one contributor.
  const again = await call(
    "createProcess",
    request("/api/processes", "POST", { ...process, coordinator: "Solo Recruiter" }, "t1"),
    undefined,
    201,
  );
  await call(
    "createReview",
    request("/api/reviews", "POST", { ...reviewDraft, processId: again.process.id }, "t1"),
    undefined,
    201,
  );
  const again2 = await call(
    "createProcess",
    request(
      "/api/processes",
      "POST",
      { ...process, coordinator: "Solo Recruiter", role: "Second role" },
      "t1",
    ),
    undefined,
    201,
  );
  await call(
    "createReview",
    request("/api/reviews", "POST", { ...reviewDraft, processId: again2.process.id }, "t1"),
    undefined,
    201,
  );
  const solo = (
    await call("listReviews", request("/api/reviews", "GET", undefined, "b"))
  ).reviews.filter((r) => r.company === company && r.coordinator === "Solo Recruiter");
  assert.equal(solo.length, 2);
  const scores = await call("companies", request("/api/companies", "GET", undefined, null));
  assert.equal(scores.companies.find((c) => c.company === company).contributors, 5);
  checks += 2;
}

// Through an agency, the recruiter and the company's own HR are rated separately.
{
  const company = "Two Sided Labs";
  const stats = async (who = null) =>
    (await call("companies", request("/api/companies", "GET", undefined, who))).companies.find(
      (c) => c.company === company,
    );
  const add = async (agency, actor) =>
    (
      await call(
        "createProcess",
        request("/api/processes", "POST", { ...entry, company, agency }, actor),
        undefined,
        201,
      )
    ).process.id;
  const processId = await add("Synthetic agency", "two");
  const draft = { ...reviewDraft, processId, rating: 2 };
  const post = (change, actor, status) =>
    call(
      "createReview",
      request("/api/reviews", "POST", { ...draft, ...change }, actor),
      undefined,
      status,
    );
  const answersGiven = {
    coordinator: "Company Side Person",
    rating: 5,
    promised: "no",
    onTime: "not-applicable",
    closure: "yes",
    feedback: "Generic",
    informed: "Yes",
  };
  const companyHr = { ...answersGiven, note: "PRIVATE-COMPANY-WORDS" };
  await post({ companyHr }, null, 401);
  await post({ companyHr }, "b", 404);
  await post({ companyHr: { ...answersGiven, rating: 0 } }, "two", 400);
  await post({ companyHr: { ...answersGiven, closure: "maybe" } }, "two", 400);
  const { review: shared } = await post({}, "two", 201);
  assert.equal(await stats(), undefined, "the recruiter's rating is not the company's");
  const edit = (change, actor, status) =>
    call(
      "updateReview",
      request("/api/reviews", "PATCH", change, actor),
      shared.id,
      ...(status ? [status] : []),
    );
  await edit({ companyHr }, "b", 404);
  await edit({ companyHr }, "mod", 404);
  await edit({ companyHr }, "two");
  await edit({ informed: "No" }, "two");
  for (const who of [null, "b", "two", "mod"]) {
    const s = await stats(who);
    assert.equal(s.rating, 5);
    assert.equal(s.decisionRate, 1);
    assert.equal(s.silenceRate, 0);
    assert.ok(!JSON.stringify(s).includes("Company Side Person"), "company scores name nobody");
    const feed = await call("listReviews", request("/api/reviews", "GET", undefined, who));
    const seen = feed.reviews.find((r) => r.id === shared.id);
    assert.equal(seen.rating, 2, "the recruiter keeps their own rating");
    assert.deepEqual(seen.companyHr, answersGiven);
    checks += 6;
  }
  await edit({ companyHr: null }, "two");
  assert.equal(await stats(), undefined, "the company rating can be taken back");
  // Without an agency there is one rating, so a second one is ignored.
  const direct = await add("", "two");
  const { review: single } = await post({ processId: direct, companyHr }, "two", 201);
  assert.equal(single.companyHr, undefined);
  assert.equal((await stats()).rating, 2);
  checks += 4;
}

// Account deletion removes everything linked to the account and nobody else's data.
{
  const goner = await call(
    "createProcess",
    request("/api/processes", "POST", entry, "gone"),
    undefined,
    201,
  );
  await call(
    "createReview",
    request("/api/reviews", "POST", { ...reviewDraft, processId: goner.process.id }, "gone"),
    undefined,
    201,
  );
  const keeper = await call("listProcesses", request("/api/processes", "GET", undefined, "t2"));
  await call(
    "deleteAccount",
    request("/api/account", "DELETE", { confirm: "nope" }, "gone"),
    undefined,
    400,
  );
  await call(
    "deleteAccount",
    request("/api/account", "DELETE", { confirm: "DELETE" }, null),
    undefined,
    401,
  );
  await call(
    "deleteAccount",
    request("/api/account", "DELETE", { confirm: "DELETE" }, "gone", {
      headers: { Origin: "https://hostile.example.test" },
    }),
    undefined,
    403,
  );
  const goneImports = await server.api(() =>
    imports.changeAddress(
      request("/api/imports/address", "POST", { action: "enable", consent: true }, "gone"),
    ),
  );
  const goneKey = (await goneImports.json()).key;
  assert.equal(
    await imports.ingest(
      goneKey,
      {
        from: "careers@synthetic-co.example.test",
        subject: "Application received",
        date: "Mon, 7 Dec 2026 10:00:00 +0530",
        text: "We have received your application.",
      },
      "forward",
    ),
    "stored",
  );
  checks++;
  await call("deleteAccount", request("/api/account", "DELETE", { confirm: "DELETE" }, "gone"));
  const count = (sql) => sqlite.prepare(sql).get("synthetic-user-gone").n;
  assert.equal(count("SELECT COUNT(*) n FROM interviews WHERE owner_id = ?"), 0);
  assert.equal(count("SELECT COUNT(*) n FROM reviews WHERE owner_id = ?"), 0);
  assert.equal(count("SELECT COUNT(*) n FROM sessions WHERE user_id = ?"), 0);
  assert.equal(count("SELECT COUNT(*) n FROM users WHERE id = ?"), 0);
  assert.equal(count("SELECT COUNT(*) n FROM import_addresses WHERE user_id = ?"), 0);
  assert.equal(count("SELECT COUNT(*) n FROM email_imports WHERE owner_id = ?"), 0);
  const after = await call("listProcesses", request("/api/processes", "GET", undefined, "t2"));
  assert.equal(after.processes.length, keeper.processes.length);
  checks += 5;
}

// Email import: every role sees only its own address and imports; the private key
// can only add to that user's queue; accepting creates or updates a tracker entry.
{
  const importCall = async (name, req, id, status = 200) => {
    const response = await server.api(() => imports[name](req, ...(id ? [id] : [])));
    assert.equal(response.status, status, `${name} response: ${await response.clone().text()}`);
    checks++;
    assert.match(response.headers.get("Cache-Control"), /no-store/);
    checks++;
    return response.json();
  };
  globalThis.__loopbackTestEnv.INBOUND_DOMAIN = "in.loopback.example.test";
  // Anonymous visitors cannot see or change anything.
  await importCall("listImports", request("/api/imports", "GET", undefined, null), undefined, 401);
  await importCall(
    "changeAddress",
    request("/api/imports/address", "POST", { action: "enable", consent: true }, null),
    undefined,
    401,
  );
  await importCall(
    "handleImport",
    request("/api/imports/x", "POST", { action: "accept" }, null),
    "abcdefgh-1234",
    401,
  );
  // Consent is required, and cross-site requests are refused.
  await importCall(
    "changeAddress",
    request("/api/imports/address", "POST", { action: "enable" }, "imp1"),
    undefined,
    400,
  );
  await importCall(
    "changeAddress",
    request("/api/imports/address", "POST", { action: "enable", consent: true }, "imp1", {
      headers: { Origin: "https://hostile.example.test" },
    }),
    undefined,
    403,
  );
  const empty = await importCall("listImports", request("/api/imports", "GET", undefined, "imp1"));
  assert.equal(empty.address, "");
  assert.equal(empty.ready, true);
  checks += 2;
  const mine = await importCall(
    "changeAddress",
    request("/api/imports/address", "POST", { action: "enable", consent: true }, "imp1"),
    undefined,
    201,
  );
  assert.match(mine.address, /^lb-[a-z0-9]+@in\.loopback\.example\.test$/);
  checks++;
  // Signed-in non-contributor (imp1), contributor (a) and moderator each have separate queues.
  const other = await importCall(
    "changeAddress",
    request("/api/imports/address", "POST", { action: "enable", consent: true }, "mod"),
    undefined,
    201,
  );
  assert.notEqual(other.key, mine.key);
  checks++;
  const contributor = await importCall(
    "changeAddress",
    request("/api/imports/address", "POST", { action: "enable", consent: true }, "a"),
    undefined,
    201,
  );
  // Forwarded emails: confirmation, recruitment email, noise, duplicate, unknown address.
  assert.equal(
    await imports.ingest(
      mine.key,
      {
        from: "Gmail Team <forwarding-noreply@google.com>",
        subject: "(#987654321) Gmail Forwarding Confirmation - Receive Mail from imp1@example.test",
        date: "Thu, 17 Dec 2026 10:00:00 +0530",
        text: "Click https://mail-settings.google.com/mail/vf-synthetic to confirm forwarding.",
      },
      "forward",
    ),
    "confirmation",
  );
  const applied = {
    from: "Synthetic Bank Careers <syntheticbank@myworkday.com>",
    subject: "Thank you for applying to Synthetic Bank",
    date: "Mon, 7 Dec 2026 10:00:00 +0530",
    text: "Thank you for your application for the Risk Analyst position at Synthetic Bank. PRIVATE-EMAIL-BODY-MARKER",
  };
  assert.equal(await imports.ingest(mine.key, applied, "forward"), "stored");
  assert.equal(await imports.ingest(mine.key, applied, "forward"), "duplicate");
  assert.equal(
    await imports.ingest(
      mine.key,
      { from: "friend@example.test", subject: "Weekend plans", date: "", text: "Lunch?" },
      "forward",
    ),
    "ignored",
  );
  assert.equal(await imports.ingest("lb-doesnotexist123", applied, "forward"), "unknown");
  checks += 5;
  // The email body is never stored.
  assert.equal(
    sqlite
      .prepare(
        "SELECT COUNT(*) n FROM email_imports WHERE payload LIKE '%PRIVATE-EMAIL-BODY-MARKER%'",
      )
      .get().n,
    0,
  );
  checks++;
  // The add-on endpoint needs the right key and reveals nothing about other users.
  await importCall(
    "inbound",
    request("/api/inbound", "POST", { key: "lb-wrongkey12345", ...applied }, null),
    undefined,
    404,
  );
  const sent = await importCall(
    "inbound",
    request(
      "/api/inbound",
      "POST",
      {
        key: mine.key,
        from: "Synthetic Bank Careers <syntheticbank@myworkday.com>",
        subject: "Update on your application",
        date: "Fri, 11 Dec 2026 10:00:00 +0530",
        text: "Unfortunately we will not be moving forward with your application.",
      },
      null,
    ),
  );
  assert.equal(sent.result, "stored");
  checks++;
  const queue = await importCall("listImports", request("/api/imports", "GET", undefined, "imp1"));
  assert.equal(queue.imports.length, 2);
  assert.equal(queue.confirmation.code, "987654321");
  assert.equal(queue.confirmation.link, "https://mail-settings.google.com/mail/vf-synthetic");
  checks += 3;
  for (const who of ["mod", "a"]) {
    const theirs = await importCall("listImports", request("/api/imports", "GET", undefined, who));
    assert.equal(theirs.imports.length, 0);
    assert.equal(theirs.confirmation, null);
    checks += 2;
    // Nobody else, moderator included, can accept or dismiss another user's import.
    await importCall(
      "handleImport",
      request("/api/imports/x", "POST", { action: "accept" }, who),
      queue.imports[0].id,
      404,
    );
  }
  assert.ok(contributor.key);
  checks++;
  const appliedImport = queue.imports.find((item) => item.kind === "applied");
  const rejectedImport = queue.imports.find((item) => item.kind === "rejected");
  // Accepting the application email creates a tracker entry; the rejection then updates it.
  const created = await importCall(
    "handleImport",
    request("/api/imports/x", "POST", { action: "accept" }, "imp1"),
    appliedImport.id,
    201,
  );
  assert.equal(created.process.company, "Synthetic Bank");
  assert.equal(created.process.role, "Risk Analyst");
  assert.equal(created.process.source, "Workday");
  assert.equal(created.process.appliedDate, "2026-12-07");
  checks += 4;
  const updated = await importCall(
    "handleImport",
    request("/api/imports/x", "POST", { action: "accept", company: "Synthetic Bank" }, "imp1"),
    rejectedImport.id,
  );
  assert.equal(updated.process.id, created.process.id);
  assert.equal(updated.process.stage, "Rejected");
  assert.match(updated.process.events.at(-1).detail, /4 days after applying/);
  checks += 3;
  const done = await importCall("listImports", request("/api/imports", "GET", undefined, "imp1"));
  assert.equal(done.imports.length, 0);
  checks++;
  // "Add all": past emails, oldest first, matched by company; no-company items stay.
  {
    const mail = (
      subject,
      text,
      date,
      from = "Batch Co Careers <careers@batchco.example.test>",
    ) => ({
      from,
      subject,
      text,
      date,
    });
    await imports.ingest(
      mine.key,
      mail(
        "Update on your application",
        "Unfortunately we are not moving forward.",
        "Thu, 3 Dec 2026 10:00:00 +0530",
      ),
      "forward",
    );
    await imports.ingest(
      mine.key,
      mail(
        "Application received",
        "We have received your application for the Ops Lead role.",
        "Mon, 30 Nov 2026 10:00:00 +0530",
      ),
      "forward",
    );
    await imports.ingest(
      mine.key,
      mail(
        "Interview invitation",
        "Can we schedule an interview?",
        "Tue, 1 Dec 2026 10:00:00 +0530",
        "noreply@greenhouse.io",
      ),
      "forward",
    );
    await importCall(
      "acceptAll",
      request("/api/imports", "POST", { action: "accept-all" }, null),
      undefined,
      401,
    );
    // Another user's "Add all" does not touch imp1's imports.
    const theirs = await importCall(
      "acceptAll",
      request("/api/imports", "POST", { action: "accept-all" }, "mod"),
    );
    assert.equal(theirs.added, 0);
    const all = await importCall(
      "acceptAll",
      request("/api/imports", "POST", { action: "accept-all" }, "imp1"),
    );
    assert.equal(all.added, 2);
    assert.equal(all.created, 1);
    assert.equal(all.left, 1);
    const batch = all.processes.find((p) => p.company === "Batch Co");
    assert.equal(batch.stage, "Rejected");
    assert.equal(batch.appliedDate, "2026-11-30");
    assert.match(batch.events.at(-1).detail, /3 days after applying/);
    const leftover = await importCall(
      "listImports",
      request("/api/imports", "GET", undefined, "imp1"),
    );
    assert.equal(leftover.imports.length, 1);
    assert.equal(leftover.imports[0].company, "");
    checks += 9;
    // One company's group, with the user's correction: someone else naming the same ids
    // adds nothing; the owner's named import becomes a new application.
    const ids = [leftover.imports[0].id];
    const edits = { [ids[0]]: { company: "Named Later", role: "Ops Lead" } };
    const stranger = await importCall(
      "acceptAll",
      request("/api/imports", "POST", { action: "accept-all", ids, edits }, "a"),
    );
    assert.equal(stranger.added, 0);
    await importCall(
      "acceptAll",
      request("/api/imports", "POST", { action: "accept-all", ids, edits }, null),
      undefined,
      401,
    );
    const named = await importCall(
      "acceptAll",
      request("/api/imports", "POST", { action: "accept-all", ids, edits }, "imp1"),
    );
    assert.equal(named.added, 1);
    assert.equal(named.processes[0].company, "Named Later");
    assert.equal(named.processes[0].role, "Ops Lead");
    // Both emails came from systems, not people; the timeline says so.
    assert.equal(named.processes[0].events.at(-1).from, "automated");
    assert.equal(batch.events.at(-1).from, "automated");
    checks += 5;
  }
  // An application the user sent from their own address (BCC to Loopback) is kept with
  // the recipient as the HR contact; their other sent mail is not.
  {
    const sent = (subject, text, hasCv) => ({
      from: "Imp One <imp1@example.test>",
      to: "Asha Rao <asha.rao@sentco.example.test>",
      subject,
      text,
      date: "Mon, 7 Dec 2026 10:00:00 +0530",
      hasCv,
    });
    assert.equal(
      await imports.ingest(
        mine.key,
        sent(
          "Application for Data Analyst",
          "I am writing to apply for the Data Analyst role at Sent Co. Please find attached my CV.",
          true,
        ),
        "forward",
      ),
      "stored",
    );
    assert.equal(
      await imports.ingest(mine.key, sent("Lunch?", "Free tomorrow?", false), "forward"),
      "ignored",
    );
    const list = await importCall("listImports", request("/api/imports", "GET", undefined, "imp1"));
    const own = list.imports.find((item) => item.outgoing);
    assert.equal(own.company, "Sent Co");
    assert.equal(own.person, "Asha Rao");
    const added = await importCall(
      "handleImport",
      request("/api/imports/x", "POST", { action: "accept" }, "imp1"),
      own.id,
      201,
    );
    assert.equal(added.process.coordinator, "Asha Rao");
    assert.equal(added.process.events[0].from, "you");
    // The same email at another user's address is not their own application.
    assert.notEqual(
      await imports.ingest(
        contributor.key,
        sent("Application for Data Analyst", "I am writing to apply. My CV is attached.", true),
        "forward",
      ),
      "stored",
    );
    checks += 7;
  }
  // Forwarding all mail by mistake: nothing is stored, a count triggers a warning,
  // and "Clear all" empties only the owner's list.
  {
    const before = sqlite.prepare("SELECT COUNT(*) n FROM email_imports").get().n;
    for (let i = 0; i < 16; i++)
      assert.equal(
        await imports.ingest(
          mine.key,
          {
            from: "Shop <orders@shop.example.test>",
            subject: `Your order ${i} has shipped`,
            date: "Thu, 17 Dec 2026 10:00:00 +0530",
            text: "Unfortunately your order is delayed. PRIVATE-PERSONAL-MAIL-MARKER",
          },
          "forward",
        ),
        "ignored",
      );
    assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM email_imports").get().n, before);
    assert.equal(
      sqlite
        .prepare(
          "SELECT COUNT(*) n FROM email_imports WHERE payload LIKE '%PRIVATE-PERSONAL-MAIL-MARKER%' OR payload LIKE '%Your order%'",
        )
        .get().n,
      0,
    );
    const warned = await importCall(
      "listImports",
      request("/api/imports", "GET", undefined, "imp1"),
    );
    assert.equal(warned.forwardAll, true);
    const calm = await importCall("listImports", request("/api/imports", "GET", undefined, "a"));
    assert.equal(calm.forwardAll, false);
    checks += 20;
    // Automatic forwarding: only filter or rule headers count, and only the owner sees it.
    const headers = (pairs) => ({ get: (name) => pairs[name] ?? null });
    assert.equal(
      imports.isAutoForwarded(headers({ "x-forwarded-to": "lb-x@loopbackjobs.com" })),
      true,
    );
    assert.equal(imports.isAutoForwarded(headers({ "resent-from": "me@example.test" })), true);
    assert.equal(imports.isAutoForwarded(headers({ subject: "Fwd: Interview" })), false);
    assert.equal(calm.autoForwardAt, "");
    await imports.markAutoForward(mine.key);
    await imports.markAutoForward("not-a-token");
    const auto = await importCall("listImports", request("/api/imports", "GET", undefined, "imp1"));
    assert.ok(auto.autoForwardAt);
    const stillCalm = await importCall(
      "listImports",
      request("/api/imports", "GET", undefined, "a"),
    );
    assert.equal(stillCalm.autoForwardAt, "");
    const anon = await importCall(
      "listImports",
      request("/api/imports", "GET", undefined, null),
      undefined,
      401,
    );
    assert.equal(anon.autoForwardAt, undefined);
    checks += 8;
    await imports.ingest(
      contributor.key,
      {
        from: "Careers <careers@keepme.example.test>",
        subject: "Application received",
        date: "Mon, 7 Dec 2026 10:00:00 +0530",
        text: "We have received your application.",
      },
      "forward",
    );
    await imports.ingest(
      mine.key,
      {
        from: "Careers <careers@clearme.example.test>",
        subject: "Application received",
        date: "Mon, 7 Dec 2026 10:00:00 +0530",
        text: "We have received your application.",
      },
      "forward",
    );
    await importCall(
      "acceptAll",
      request("/api/imports", "POST", { action: "dismiss-all" }, null),
      undefined,
      401,
    );
    await importCall(
      "acceptAll",
      request("/api/imports", "POST", { action: "dismiss-all" }, "imp1"),
    );
    const cleared = await importCall(
      "listImports",
      request("/api/imports", "GET", undefined, "imp1"),
    );
    assert.equal(cleared.imports.length, 0);
    const kept = await importCall("listImports", request("/api/imports", "GET", undefined, "a"));
    assert.equal(kept.imports.length, 1);
    checks += 2;
  }
  // A junk name that was waiting before the guardrails is emptied, and never added as it is.
  {
    sqlite
      .prepare(
        "INSERT INTO email_imports (id, owner_id, fingerprint, via, payload, created_at) SELECT ?, user_id, 'old-junk', 'forward', ?, ? FROM import_addresses WHERE token = ?",
      )
      .run(
        "11111111-1111-4111-8111-111111111111",
        JSON.stringify({
          kind: "applied",
          company: "Oraclecloud",
          role: "#jobtitle",
          portal: "Oracle Recruiting",
          date: "2026-12-07",
          senderDomain: "oraclecloud.com",
          subject: "Your job application",
        }),
        new Date().toISOString(),
        mine.key,
      );
    const list = await importCall("listImports", request("/api/imports", "GET", undefined, "imp1"));
    const old = list.imports.find((item) => item.id.startsWith("11111111"));
    assert.equal(old.company, "");
    assert.equal(old.role, "");
    const all = await importCall(
      "acceptAll",
      request("/api/imports", "POST", { action: "accept-all" }, "imp1"),
    );
    assert.equal(all.added, 0);
    await importCall(
      "handleImport",
      request("/api/imports/x", "POST", { action: "accept" }, "imp1"),
      old.id,
      400,
    );
    const named = await importCall(
      "handleImport",
      request("/api/imports/x", "POST", { action: "accept", company: "Synthetic Oil" }, "imp1"),
      old.id,
      201,
    );
    assert.equal(named.process.company, "Synthetic Oil");
    assert.equal(named.process.role, "Role not stated");
    checks += 5;
  }
  // Dismissing, resetting and turning off.
  await imports.ingest(mine.key, { ...applied, date: "Tue, 8 Dec 2026 10:00:00 +0530" }, "forward");
  const again = await importCall("listImports", request("/api/imports", "GET", undefined, "imp1"));
  for (const item of again.imports)
    await importCall(
      "handleImport",
      request("/api/imports/x", "POST", { action: "dismiss" }, "imp1"),
      item.id,
    );
  const reset = await importCall(
    "changeAddress",
    request("/api/imports/address", "POST", { action: "reset" }, "imp1"),
  );
  assert.notEqual(reset.key, mine.key);
  assert.equal(await imports.ingest(mine.key, applied, "forward"), "unknown");
  checks += 2;
  await importCall(
    "changeAddress",
    request("/api/imports/address", "POST", { action: "disable" }, "imp1"),
  );
  assert.equal(
    sqlite
      .prepare("SELECT COUNT(*) n FROM import_addresses WHERE user_id = ?")
      .get("synthetic-user-imp1").n,
    0,
  );
  checks++;
  delete globalThis.__loopbackTestEnv.INBOUND_DOMAIN;
}

// Migration 0014 moves only ghosted records that were stored as "Interviewing".
{
  const now = new Date().toISOString();
  const insert = sqlite.prepare(
    "INSERT INTO interviews (id, owner_id, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
  );
  insert.run(
    "legacy-ghosted-1",
    "legacy-owner",
    JSON.stringify({ stage: "Interviewing", result: "No response" }),
    now,
    now,
  );
  insert.run(
    "legacy-active-1",
    "legacy-owner",
    JSON.stringify({ stage: "Interviewing", result: "Qualified" }),
    now,
    now,
  );
  insert.run(
    "legacy-rejected-1",
    "legacy-owner",
    JSON.stringify({ stage: "Rejected", result: "No response" }),
    now,
    now,
  );
  sqlite.exec(await readFile(resolve(root, "drizzle", "0014_no_reply_stage.sql"), "utf8"));
  const stageOf = (id) =>
    JSON.parse(sqlite.prepare("SELECT payload FROM interviews WHERE id = ?").get(id).payload).stage;
  assert.equal(stageOf("legacy-ghosted-1"), "No reply");
  assert.equal(stageOf("legacy-active-1"), "Interviewing");
  assert.equal(stageOf("legacy-rejected-1"), "Rejected");
  checks += 3;
  sqlite.exec("DELETE FROM interviews WHERE owner_id = 'legacy-owner'");
}

// Independent sign-in: identity comes only from a valid session cookie.
{
  const auth = await import(
    new URL(`file:///${resolve(generated, "auth.mjs").replaceAll("\\", "/")}`)
  );
  const spoofed = new Request("https://loopback.example.test/api/session", {
    headers: {
      "oai-authenticated-user-id": "synthetic-user-mod",
      "oai-authenticated-user-email": "moderator@example.test",
    },
  });
  assert.equal((await server.session(spoofed)).signedIn, false);
  checks++;
  await call("listProcesses", spoofed, undefined, 401);
  const forged = new Request("https://loopback.example.test/api/session", {
    headers: { Cookie: "__Host-loopback_session=not-a-real-token" },
  });
  assert.equal((await server.session(forged)).signedIn, false);
  checks++;
  const expiredToken = "synthetic-expired-session";
  sqlite
    .prepare(
      "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
    )
    .run(
      createHash("sha256").update(expiredToken).digest("hex"),
      "synthetic-user-a",
      "2020-01-01T00:00:00.000Z",
      "2020-01-02T00:00:00.000Z",
    );
  const expired = new Request("https://loopback.example.test/api/session", {
    headers: { Cookie: "__Host-loopback_session=" + expiredToken },
  });
  assert.equal((await server.session(expired)).signedIn, false);
  checks++;
  for (const [input, output] of [
    ["/#journal", "/#journal"],
    ["https://evil.example", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    [null, "/"],
  ]) {
    assert.equal(auth.safeReturnTo(input), output);
    checks++;
  }
  // Without Google credentials or a local dev flag, sign-in refuses instead of guessing.
  const refused = await auth.signIn(new Request("https://loopback.example.test/signin"));
  assert.equal(refused.status, 503);
  checks++;
  globalThis.__loopbackTestEnv.DEV_LOGIN = "1";
  const remote = await auth.signIn(new Request("https://loopback.example.test/signin"));
  assert.equal(remote.status, 503, "dev login must never work off localhost");
  checks++;
  const local = await auth.signIn(
    new Request("http://localhost:5173/signin?return_to=%2F%23journal"),
  );
  assert.equal(local.status, 302);
  assert.equal(local.headers.get("Location"), "/#journal");
  const cookieValue = local.headers.get("Set-Cookie").match(/loopback_session=([^;]+)/)[1];
  const localUser = await server.session(
    new Request("http://localhost:5173/api/session", {
      headers: { Cookie: "loopback_session=" + cookieValue },
    }),
  );
  assert.equal(localUser.signedIn, true);
  checks += 3;
  const out = await auth.signOut(
    new Request("http://localhost:5173/signout", {
      headers: { Cookie: "loopback_session=" + cookieValue },
    }),
  );
  assert.equal(out.status, 302);
  const after = await server.session(
    new Request("http://localhost:5173/api/session", {
      headers: { Cookie: "loopback_session=" + cookieValue },
    }),
  );
  assert.equal(after.signedIn, false);
  checks += 2;
  delete globalThis.__loopbackTestEnv.DEV_LOGIN;
  globalThis.__loopbackTestEnv.GOOGLE_CLIENT_ID = "synthetic-client";
  globalThis.__loopbackTestEnv.GOOGLE_CLIENT_SECRET = "synthetic-secret";
  const google = await auth.signIn(new Request("https://loopback.example.test/signin"));
  const location = new URL(google.headers.get("Location"));
  assert.equal(location.origin, "https://accounts.google.com");
  assert.equal(location.searchParams.get("code_challenge_method"), "S256");
  assert.equal(
    location.searchParams.get("redirect_uri"),
    "https://loopback.example.test/auth/callback",
  );
  checks += 3;
  // A callback whose state does not match this browser's cookie is rejected (login CSRF).
  const csrf = await auth.callback(
    new Request(
      "https://loopback.example.test/auth/callback?code=x&state=" +
        location.searchParams.get("state"),
    ),
  );
  assert.equal(csrf.status, 400);
  checks++;
  delete globalThis.__loopbackTestEnv.GOOGLE_CLIENT_ID;
  delete globalThis.__loopbackTestEnv.GOOGLE_CLIENT_SECRET;
}

if (process.argv.includes("--load")) {
  const { createServer } = await import("node:http");
  const users = Array.from({ length: 50 }, (_, i) => ({
    id: "bench" + i,
    browser: crypto.randomUUID(),
  }));
  for (const u of users)
    for (let i = 0; i < 10; i++)
      await server.createProcess(request("/api/processes", "POST", entry, u.id));
  const http = createServer(async (req, res) => {
    const [, actor, route] = req.url.split("/");
    const u = users[Number(actor)];
    const write = route === "beta" || route === "createProcess";
    const payload =
      route === "beta"
        ? { browser: u.browser, feature: "journal" }
        : route === "createProcess"
          ? entry
          : undefined;
    const result = await server.api(() =>
      server[route](request("/api/" + route, write ? "POST" : "GET", payload, u.id)),
    );
    res.writeHead(result.status, { "Content-Type": "application/json" });
    res.end(await result.text());
  });
  await new Promise((resolve) => http.listen(0, "127.0.0.1", resolve));
  try {
    for (const concurrency of [10, 25, 50]) {
      const ms = [],
        start = performance.now();
      let errors = 0;
      await Promise.all(
        users.slice(0, concurrency).map(async (u, i) => {
          for (let j = 0; j < 20; j++) {
            const route = ["listProcesses", "listReviews", "managers", "beta", "createProcess"][
              j % 5
            ];
            const t = performance.now();
            try {
              const r = await fetch(
                "http://127.0.0.1:" + http.address().port + "/" + i + "/" + route,
                { signal: AbortSignal.timeout(10000) },
              );
              const body = await r.json();
              if (
                !r.ok ||
                body.error ||
                (route === "listProcesses" && body.processes.length < 10) ||
                (route === "beta" && !body.ok) ||
                (route === "createProcess" && !body.process)
              )
                errors++;
            } catch {
              errors++;
            }
            ms.push(performance.now() - t);
          }
        }),
      );
      ms.sort((a, b) => a - b);
      console.log(
        JSON.stringify({
          concurrency,
          requests: ms.length,
          errors,
          p95ms: Math.ceil(ms[Math.ceil(ms.length * 0.95) - 1]),
          elapsedMs: Math.ceil(performance.now() - start),
        }),
      );
      assert.equal(errors, 0);
    }
  } finally {
    http.close();
  }
}

// Voice notes and people search: signed-in only, inside daily limits, nothing invented.
{
  const voice = await import(
    new URL(`file:///${resolve(generated, "voice-api.mjs").replaceAll("\\", "/")}`)
  );
  const env = globalThis.__loopbackTestEnv;
  const run = async (name, req, status) => {
    const response = await server.api(() => voice[name](req));
    assert.equal(response.status, status, `${name}: ${await response.clone().text()}`);
    checks++;
    return response.json();
  };
  const today = new Date().toISOString().slice(0, 10);
  const audio = (identity, data = "UklGRsynthetic", type = "audio/wav", extra = {}) => {
    const { headers } = request("/", "GET", undefined, identity);
    headers.set("Content-Type", type);
    for (const [k, v] of Object.entries(extra)) headers.set(k, v);
    return new Request("https://loopback.example.test/api/voice/transcribe", {
      method: "POST",
      headers,
      body: data,
    });
  };
  const said = (identity, change = {}) =>
    request(
      "/api/voice/extract",
      "POST",
      { text: "I met Synthetic Person at Synthetic Bank yesterday.", today, ...change },
      identity,
    );
  const person = (identity, name = "Synthetic Person") =>
    request("/api/people", "POST", { name, company: "Synthetic Bank" }, identity);

  // Anonymous visitors can't spend the free allowance.
  await run("transcribe", audio(null), 401);
  await run("extract", said(null), 401);
  await run("findPeople", person(null), 401);
  // Without Workers AI (local development) the answer is clear and nothing is counted.
  await run("transcribe", audio("voice"), 503);

  const calls = [];
  let answer = () => ({ text: " hello " });
  env.AI = {
    async run(model, input) {
      calls.push({ model, input });
      return answer();
    },
  };
  assert.equal((await run("transcribe", audio("voice"), 200)).text, "hello");
  await run("transcribe", audio("voice", "not-a-wav"), 400);
  await run("transcribe", audio("voice", "UklGR", "text/plain"), 415);
  await run("transcribe", audio("voice", "UklGR" + "A".repeat(2_700_000)), 413);
  await run(
    "transcribe",
    audio("voice", "UklGR", "audio/wav", { Origin: "https://hostile.example.test" }),
    403,
  );
  assert.equal(calls.length, 1);

  // A failed call is given back; the shared free allowance has its own message.
  const used = (identity, kind) =>
    sqlite
      .prepare("SELECT count FROM voice_usage WHERE user_id = ? AND kind = ?")
      .get(identity === "*" ? "*" : `synthetic-user-${identity}`, kind)?.count ?? 0;
  answer = () => {
    throw new Error("4006: you have used up your daily free allocation of 10,000 neurons");
  };
  assert.match((await run("transcribe", audio("voice"), 429)).error, /used up/);
  answer = () => {
    throw new Error("PRIVATE upstream detail");
  };
  assert.doesNotMatch((await run("transcribe", audio("voice"), 502)).error, /PRIVATE/);
  assert.equal(used("voice", "minutes"), 1);

  // The model's answer is checked: invented people and impossible values are dropped.
  answer = () => ({
    response: {
      company: "Synthetic Bank",
      hrName: "Invented Name",
      hrRating: 9,
      rounds: [{ kind: "Technical", people: [{ name: "Synthetic Person", rating: 4 }] }],
      nextUpdate: "2026-02-30",
    },
  });
  const { details } = await run("extract", said("voice"), 200);
  assert.equal(details.company, "Synthetic Bank");
  assert.equal(details.hrName, "");
  assert.equal(details.hrRating, 0);
  assert.equal(details.nextUpdate, "");
  assert.equal(details.rounds[0].people[0].name, "Synthetic Person");
  await run("extract", said("voice", { text: "short" }), 400);
  await run("extract", said("voice", { today: "2020-01-01" }), 400);
  answer = () => ({ response: "not json" });
  await run("extract", said("voice"), 502);

  // Rating suggestions: own entries only, listed choices only, nothing stored.
  const { process: rated } = await call(
    "createProcess",
    request(
      "/api/processes",
      "POST",
      {
        ...entry,
        rounds: [
          {
            kind: "Hiring manager",
            result: "No response",
            feedback: "Not provided",
            minutes: 0,
            people: [
              {
                name: "Synthetic Manager",
                rating: 0,
                conduct: "Not recorded",
                balance: "Not discussed",
              },
              {
                name: "Synthetic Unrated",
                rating: 0,
                conduct: "Not recorded",
                balance: "Not discussed",
              },
            ],
          },
        ],
      },
      "rater",
    ),
    undefined,
    201,
  );
  const suggest = (identity, change = {}) =>
    request(
      "/api/ratings",
      "POST",
      {
        processId: rated.id,
        text: "PRIVATE-ACCOUNT-MARKER he asked irrelevant things.",
        ...change,
      },
      identity,
    );
  answer = () => ({
    response: {
      hr: { informed: "Yes", closure: "maybe", rating: 7 },
      people: [
        { id: "0.0", relevant: "No", conduct: "Dismissive", balance: "Seemed poor" },
        { id: "4.2", relevant: "No" },
      ],
    },
  });
  await run("suggestRatings", suggest(null), 401);
  await run("suggestRatings", suggest("voice"), 404);
  await run("suggestRatings", suggest("rater", { text: "short" }), 400);
  const { suggestion } = await run("suggestRatings", suggest("rater"), 200);
  assert.equal(suggestion.hr.informed, "Yes");
  assert.equal(suggestion.hr.closure, "");
  assert.equal(suggestion.hr.rating, 0);
  assert.deepEqual(Object.keys(suggestion.people), ["0.0"]);
  assert.equal(suggestion.people["0.0"].relevant, "No");
  assert.equal(
    sqlite
      .prepare("SELECT COUNT(*) n FROM interviews WHERE payload LIKE '%PRIVATE-ACCOUNT-MARKER%'")
      .get().n,
    0,
  );
  checks += 6;
  // Once shared, an interviewer's answers are public and the private notes are not.
  const answered = rated.rounds.map((r) => ({
    ...r,
    people: r.people.map((p) =>
      p.name === "Synthetic Unrated" ? p : { ...p, relevant: "No", engaged: "No", rating: 1 },
    ),
  }));
  await call(
    "updateProcess",
    request("/api/processes", "PATCH", { rounds: answered }, "rater"),
    rated.id,
  );
  await call(
    "createReview",
    request(
      "/api/reviews",
      "POST",
      { ...reviewDraft, processId: rated.id, shareRounds: true },
      "rater",
    ),
    undefined,
    201,
  );
  const open = await call("listReviews", request("/api/reviews", "GET", undefined, null));
  const met = open.reviews
    .flatMap((r) => r.rounds)
    .flatMap((r) => r.people)
    .find((p) => p.name === "Synthetic Manager");
  assert.equal(met.relevant, "No");
  assert.equal(met.engaged, "No");
  // Someone named in the entry but never rated is not published.
  assert.ok(!JSON.stringify(open).includes("Synthetic Unrated"));
  checks++;
  assert.ok(!JSON.stringify(open).includes("PRIVATE-"));
  checks += 3;

  // Limits are per person: one heavy user can't lock out another.
  answer = () => ({ response: {} });
  while (used("voice", "notes") < voice.DAILY.notes) await run("extract", said("voice"), 200);
  await run("extract", said("voice"), 429);
  await run("extract", said("voice-2"), 200);

  // People search: off without a key, then through Brave only, never LinkedIn itself.
  assert.deepEqual(await run("findPeople", person("voice"), 200), { searched: false, matches: [] });
  env.BRAVE_SEARCH_KEY = "synthetic-key";
  const realFetch = globalThis.fetch;
  const fetched = [];
  globalThis.fetch = async (url) => {
    fetched.push(new URL(url));
    return Response.json({
      web: {
        results: [
          { url: "https://example.test/in/x", title: "Not LinkedIn" },
          {
            url: "https://in.linkedin.com/in/synthetic-person?trk=x",
            title: "Synthetic Person - Recruiter - Synthetic Bank | LinkedIn",
          },
        ],
      },
    });
  };
  try {
    const found = await run("findPeople", person("voice", 'Synthetic "Person" -site:x'), 200);
    assert.deepEqual(found.matches, [
      {
        name: "Synthetic Person",
        headline: "Recruiter · Synthetic Bank",
        url: "https://www.linkedin.com/in/synthetic-person",
      },
    ]);
    assert.equal(fetched[0].hostname, "api.search.brave.com");
    assert.doesNotMatch(fetched[0].searchParams.get("q").slice(20), /["]|\s-/);
    // The total for everyone holds even when each person is under their own limit.
    for (let i = 0; i < voice.PEOPLE_TOTAL + 5; i++)
      await run("findPeople", person("voice-many-" + (i % 6)), 200);
    assert.equal(fetched.length, voice.PEOPLE_TOTAL);
    assert.equal(used("*", "people"), voice.PEOPLE_TOTAL);
  } finally {
    globalThis.fetch = realFetch;
    delete env.BRAVE_SEARCH_KEY;
    delete env.AI;
  }

  // An interviewer's profile link is saved privately and never shared.
  const link = "https://www.linkedin.com/in/synthetic-interviewer";
  const { process: linked } = await call(
    "createProcess",
    request(
      "/api/processes",
      "POST",
      {
        ...entry,
        rounds: [
          {
            kind: "Technical",
            result: "Qualified",
            feedback: "Generic",
            minutes: 45,
            people: [
              {
                name: "Synthetic Person",
                rating: 4,
                conduct: "Respectful",
                balance: "Not discussed",
                linkedinUrl: link + "/?trk=x",
              },
            ],
          },
        ],
      },
      "voice",
    ),
    undefined,
    201,
  );
  assert.equal(linked.rounds[0].people[0].linkedinUrl, link);
  const { review: sharedVoice } = await call(
    "createReview",
    request(
      "/api/reviews",
      "POST",
      { ...reviewDraft, processId: linked.id, shareRounds: true },
      "voice",
    ),
    undefined,
    201,
  );
  assert.equal(sharedVoice.rounds[0].people[0].name, "Synthetic Person");
  assert.doesNotMatch(JSON.stringify(sharedVoice), /synthetic-interviewer/);
  // Contributor, non-contributor, moderator and visitor feeds carry no interviewer link.
  for (const who of ["voice", "voice-2", "mod", null])
    assert.doesNotMatch(
      JSON.stringify(await call("listReviews", request("/api/reviews", "GET", undefined, who))),
      /synthetic-interviewer/,
    );
  await call("deleteAccount", request("/api/account", "DELETE", { confirm: "DELETE" }, "voice"));
  assert.equal(used("voice", "notes"), 0);
  checks += 18;
}

// Company response times: counted automatically once the tracker has shown the notice,
// the public average moves by itself, and turning it off or deleting removes a candidate's share.
{
  const sharing = await import(
    new URL(`file:///${resolve(generated, "response-sharing.mjs").replaceAll("\\", "/")}`)
  );
  const change = async (data, who, status = 200, options) => {
    const response = await server.api(() =>
      sharing.changeResponseSharing(request("/api/response-times", "POST", data, who, options)),
    );
    assert.equal(response.status, status);
    checks++;
    return response.json();
  };
  const isSharing = async (who, status = 200) => {
    const response = await server.api(() =>
      sharing.responseSharing(request("/api/response-times", "GET", undefined, who)),
    );
    assert.equal(response.status, status);
    return (await response.json()).sharing;
  };
  const paytm = async (who = null) =>
    (await call("companies", request("/api/companies", "GET", undefined, who))).responses.find(
      (c) => c.company === "Synthetic Pay",
    );
  const application = (rejectedOn, from = "automated", extra = {}) => ({
    ...entry,
    company: "Synthetic Pay",
    role: "Product manager",
    stage: "Rejected",
    coordinator: "Hidden Recruiter",
    notes: "hidden private note",
    rounds: [],
    interviewed: false,
    appliedDate: "2026-09-01",
    lastContact: rejectedOn,
    nextUpdate: "",
    events: [
      { id: "resp-event-1", date: "2026-09-01", title: "Application received", detail: "", from },
      { id: "resp-event-2", date: rejectedOn, title: "Rejection", detail: "secret detail", from },
    ],
    ...extra,
  });
  const add = async (data, who) =>
    (await call("createProcess", request("/api/processes", "POST", data, who), undefined, 201))
      .process;
  const enable = { action: "enable", consent: true };
  const start = { action: "start" };
  const stored = (who) =>
    sqlite
      .prepare("SELECT COUNT(*) n FROM response_times WHERE owner_id = ?")
      .get(`synthetic-user-${who}`).n;

  // Nothing counts before the notice, which only a signed-in owner on this site can start.
  const first = await add(application("2026-10-31"), "rt1");
  assert.equal(stored("rt1"), 0);
  assert.equal(await paytm(), undefined);
  assert.equal(await isSharing("rt1"), false);
  assert.equal(await isSharing(null, 401), undefined);
  for (const action of ["start", "enable", "disable"]) await change({ action }, null, 401);
  await change({ action: "other" }, "rt1", 400);
  await change(start, "rt1", 403, { headers: { Origin: "https://hostile.example.test" } });
  assert.equal(stored("rt1"), 0);

  // The notice includes what is already tracked: 60 days, rounded for one candidate.
  await change(start, "rt1");
  assert.equal(await isSharing("rt1"), true);
  assert.deepEqual((await paytm()).ats, { days: 61, candidates: 1 });

  // Another candidate sees the notice first, then gets rejected after 90 days: the average is 75.
  await change(start, "rt2");
  const second = await add(application("2026-11-30"), "rt2");
  const both = await paytm();
  assert.deepEqual(both.ats, { days: 75, candidates: 2 });
  assert.equal(both.person, null);
  assert.deepEqual(both.roles, [
    { role: "Product manager", candidates: 2, ats: { days: 75, candidates: 2 }, person: null },
  ]);

  // An entry a misread email saved under the owner's own name is never shared.
  sqlite
    .prepare("UPDATE users SET name = 'Synthetic Owner' WHERE id = ?")
    .run("synthetic-user-rt2");
  await add({ ...application("2026-10-31"), company: "synthetic owner " }, "rt2");
  await add({ ...application("2026-10-31"), company: "Do Not Reply" }, "rt2");
  assert.equal(stored("rt2"), 1);

  // Visitor, non-contributor, contributor and moderator see the same anonymous numbers.
  for (const who of [null, "rt3", "t1", "mod"]) {
    const seen = await paytm(who);
    assert.deepEqual(seen, both);
    assert.doesNotMatch(
      JSON.stringify(seen),
      /Hidden|hidden|secret|2026-|synthetic-user|@example|resp-event/,
    );
  }

  // A person's reply is a separate number, and corrections move the average.
  await call(
    "updateProcess",
    request(`/api/processes/${second.id}`, "PATCH", application("2026-09-11", "person"), "rt2"),
    second.id,
  );
  const split = await paytm();
  assert.deepEqual(split.ats, { days: 61, candidates: 1 });
  assert.deepEqual(split.person, { days: 14, candidates: 1 });

  // Imported rejection emails count by themselves, one at a time and with "Add all".
  const { key } = await (
    await server.api(() =>
      imports.changeAddress(request("/api/imports/address", "POST", enable, "rt3")),
    )
  ).json();
  await change(start, "rt3");
  const mail = (subject, text, date) =>
    imports.ingest(
      key,
      { from: "Synthetic Pay <no-reply@myworkday.com>", subject, date, text },
      "forward",
    );
  const list = async () =>
    (
      await (
        await server.api(() =>
          imports.listImports(request("/api/imports", "GET", undefined, "rt3")),
        )
      ).json()
    ).imports;
  const received = "Thank you for applying to Synthetic Pay for the Product manager position.";
  const refused =
    "Thank you for applying to Synthetic Pay for the Product manager position. Unfortunately, we will not be moving forward with your application.";
  assert.equal(
    await mail("Application received", received, "Tue, 1 Sep 2026 10:00:00 +0530"),
    "stored",
  );
  assert.equal(
    await mail("Update on your application", refused, "Mon, 30 Nov 2026 10:00:00 +0530"),
    "stored",
  );
  const [appliedMail, rejectedMail] = await list();
  for (const item of [appliedMail, rejectedMail])
    await server.api(() =>
      imports.handleImport(
        request(`/api/imports/${item.id}`, "POST", { action: "accept" }, "rt3"),
        item.id,
      ),
    );
  assert.deepEqual((await paytm()).ats, { days: 75, candidates: 2 });
  const { processes: mine } = await call(
    "listProcesses",
    request("/api/processes", "GET", undefined, "rt3"),
  );
  await call(
    "deleteProcess",
    request(`/api/processes/${mine[0].id}`, "DELETE", undefined, "rt3"),
    mine[0].id,
  );
  assert.deepEqual((await paytm()).ats, { days: 61, candidates: 1 });
  await mail("Application received again", received, "Tue, 1 Sep 2026 11:00:00 +0530");
  await mail("Your application update", refused, "Mon, 30 Nov 2026 11:00:00 +0530");
  await server.api(() =>
    imports.acceptAll(request("/api/imports", "POST", { action: "accept-all" }, "rt3")),
  );
  assert.deepEqual((await paytm()).ats, { days: 75, candidates: 2 });

  // Stopping removes that candidate at once and later changes stay private.
  await change({ action: "disable" }, "rt3");
  assert.equal(stored("rt3"), 0);
  assert.deepEqual((await paytm()).ats, { days: 61, candidates: 1 });
  await add(application("2026-11-30"), "rt3");
  assert.equal(stored("rt3"), 0);
  // The notice never overrides a user who turned it off; only they can turn it on again.
  assert.deepEqual(await change(start, "rt3"), { sharing: false, noticed: true });
  assert.equal(stored("rt3"), 0);
  assert.deepEqual(await change(enable, "rt3"), { sharing: true, noticed: true });
  assert.ok(stored("rt3") > 0);
  // Turning it off before ever starting also holds.
  await change({ action: "disable" }, "rt4");
  await change(start, "rt4");
  await add(application("2026-11-30"), "rt4");
  assert.equal(stored("rt4"), 0);
  await change({ action: "disable" }, "rt3");
  // One user cannot change another user's share.
  await call(
    "updateProcess",
    request(`/api/processes/${first.id}`, "PATCH", application("2026-09-02"), "rt2"),
    first.id,
    404,
  );
  assert.deepEqual((await paytm()).ats, { days: 61, candidates: 1 });
  await call("deleteAccount", request("/api/account", "DELETE", { confirm: "DELETE" }, "rt1"));
  assert.equal((await paytm()).ats, null);
  assert.equal(
    sqlite
      .prepare("SELECT COUNT(*) n FROM response_sharing WHERE user_id = ?")
      .get("synthetic-user-rt1").n,
    0,
  );
  checks += 38;
}

sqlite.close();
console.log(
  `PASS: ${checks} backend assertions covering auth, ownership, public privacy, validation, review snapshots, and cleanup.`,
);
