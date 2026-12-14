import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import ts from 'typescript';

// Exercise the actual API implementation against SQLite using the D1 contract.
// Runtime-only outputs and all synthetic test data stay outside source control.
const root = process.cwd();
const generated = resolve(root, 'work/backend-check');
await mkdir(resolve(generated, 'backend'), { recursive: true });
for (const [input, output] of [['lib/types.ts', 'types.mjs'], ['lib/backend/validation.ts', 'backend/validation.mjs'], ['lib/server.ts', 'server.mjs']]) {
  const source = await readFile(resolve(root, input), 'utf8');
  let code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  code = code.replace(/import\s*\{\s*env\s*\}\s*from\s*["']cloudflare:workers["'];?/, 'const env = globalThis.__loopbackTestEnv;');
  code = code.replace(/from (["'])(\.\.?\/[^"']+)\1/g, (_, quote, specifier) => `from ${quote}${specifier}.mjs${quote}`);
  await writeFile(resolve(generated, output), code);
}

const sqlite = new DatabaseSync(':memory:');
for (const name of (await readdir(resolve(root, 'drizzle'))).filter(name => name.endsWith('.sql')).sort()) {
  const sql = await readFile(resolve(root, 'drizzle', name), 'utf8');
  for (const statement of sql.split('--> statement-breakpoint').filter(value => value.trim())) sqlite.exec(statement);
}
function prepared(sql, args = []) {
  return {
    bind(...values) { return prepared(sql, values); },
    async first() { return sqlite.prepare(sql).get(...args) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...args), success: true }; },
    async run() { const result = sqlite.prepare(sql).run(...args); return { success: true, meta: { changes: result.changes } }; },
  };
}
const database = {
  prepare: prepared,
  async batch(statements) {
    sqlite.exec('BEGIN');
    try { const results = []; for (const statement of statements) results.push(await statement.run()); sqlite.exec('COMMIT'); return results; }
    catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  },
};
globalThis.__loopbackTestEnv = { DB: database, MODERATOR_EMAILS: 'moderator@example.test' };
const server = await import(new URL(`file:///${resolve(generated, 'server.mjs').replaceAll('\\', '/')}`));
function request(path, method = 'GET', data, identity = 'a', options = {}) {
  const headers = new Headers({ ...options.headers });
  if (identity) {
    headers.set('oai-authenticated-user-id', `synthetic-user-${identity}`);
    headers.set('oai-authenticated-user-email', identity === 'mod' ? 'moderator@example.test' : `${identity}@example.test`);
    headers.set('oai-authenticated-user-full-name', `Test ${identity}`);
  }
  if (data !== undefined) headers.set('Content-Type', 'application/json');
  return new Request(`https://loopback.example.test${path}`, { method, headers, ...(data !== undefined ? { body: JSON.stringify(data) } : {}) });
}
let checks = 0;
async function call(name, req, id, status = 200) {
  const response = await server.api(() => server[name](req, ...(id ? [id] : [])));
  assert.equal(response.status, status, `${name} response: ${await response.clone().text()}`); checks++;
  assert.match(response.headers.get('Cache-Control'), /no-store/); checks++;
  return response.json();
}
const entry = {
  company: 'Synthetic hiring team', role: 'Product analyst', stage: 'Interviewing', coordinator: 'Synthetic coordinator',
  linkedinUrl: 'https://in.linkedin.com/in/synthetic-contact/?tracking=example#section', agency: 'Synthetic agency', channel: 'WhatsApp',
  appliedDate: '2026-12-01', lastContact: '2026-12-05', nextUpdate: '2026-12-09', notes: 'PRIVATE-NOTE-MARKER',
  events: [{ id: 'test-event-001', date: '2026-12-05', title: 'Interview completed', detail: 'PRIVATE-TIMELINE-MARKER' }],
};
await call('listProcesses', request('/api/processes', 'GET', undefined, null), undefined, 401);
await call('createProcess', request('/api/processes', 'POST', entry, null), undefined, 401);
await call('createProcess', request('/api/processes', 'POST', entry, 'a', { headers: { Origin: 'https://hostile.example.test' } }), undefined, 403);
await call('createProcess', request('/api/processes', 'POST', { ...entry, linkedinUrl: 'javascript:alert(1)' }), undefined, 400);
await call('createProcess', request('/api/processes', 'POST', { ...entry, linkedinUrl: 'https://linkedin.com.hostile.test/in/a' }), undefined, 400);
await call('createProcess', request('/api/processes', 'POST', { ...entry, appliedDate: '2026-02-30' }), undefined, 400);
await call('createProcess', request('/api/processes', 'POST', { ...entry, isDemo: true }), undefined, 400);
const { process: interviewRecord } = await call('createProcess', request('/api/processes', 'POST', entry), undefined, 201);
assert.equal(interviewRecord.linkedinUrl, 'https://www.linkedin.com/in/synthetic-contact'); checks++;
const patchTime={source:'Naukri',timeLog:[{date:'2026-01-01',activity:'Preparation',minutes:75}],interviewed:true}
await call('updateProcess',request('/api/processes','PATCH',patchTime),interviewRecord.id)
await call('updateProcess',request('/api/processes','PATCH',{timeLog:[{minutes:-1}]}),interviewRecord.id,400)
const a = await call('listProcesses', request('/api/processes'));
const b = await call('listProcesses', request('/api/processes', 'GET', undefined, 'b'));
assert.equal(a.processes[0].timeLog[0].minutes,75);assert.equal(a.processes[0].source,"Naukri");assert.equal(a.processes.length, 1); assert.equal(b.processes.length, 0); checks += 2;
await call('updateProcess', request(`/api/processes/${interviewRecord.id}`, 'PATCH', { notes: 'intrusion' }, 'b'), interviewRecord.id, 404);
await call('deleteProcess', request(`/api/processes/${interviewRecord.id}`, 'DELETE', undefined, 'b'), interviewRecord.id, 404);

const reviewDraft = {
  processId: interviewRecord.id, rating: 4, promised: 'yes', onTime: 'yes', closure: 'ongoing', feedback: 'Generic',
  title: 'A synthetic communication experience', comment: 'Specific synthetic feedback for testing the public snapshot.', period: 'December 2026',
  company: 'FORGED-COMPANY', evidence: 'Verified', isDemo: false,
};
await call('createReview', request('/api/reviews', 'POST', reviewDraft, 'b'), undefined, 404);
await call('createReview', request('/api/reviews', 'POST', { ...reviewDraft, rating: 9 }), undefined, 400);
const { review } = await call('createReview', request('/api/reviews', 'POST', reviewDraft), undefined, 201);
assert.equal(review.company, entry.company); assert.equal(review.evidence, 'Self-reported'); checks += 2;
await call('createReview', request('/api/reviews', 'POST', reviewDraft), undefined, 409);
for(const actor of [null,'b']) {
 const locked=await call('listReviews',request('/api/reviews','GET',undefined,actor))
 assert.deepEqual(locked,{unlocked:false,reviews:[]}); checks++
}
const other=await call('createProcess',request('/api/processes','POST',entry,'b'),undefined,201)
assert.equal((await call('listReviews',request('/api/reviews','GET',undefined,'b'))).unlocked,false)
await call('createReview',request('/api/reviews','POST',{...reviewDraft,processId:other.process.id},'b'),undefined,201)
const publicResult = await call('listReviews', request('/api/reviews','GET',undefined,'b')); publicResult.reviews=publicResult.reviews.filter(x=>!x.mine);
const publicText = JSON.stringify(publicResult);
for (const marker of ['PRIVATE-NOTE-MARKER', 'PRIVATE-TIMELINE-MARKER', 'synthetic-user-a', 'a@example.test', 'FORGED-COMPANY','Naukri','Preparation']) {
  assert.ok(!publicText.includes(marker), `Public records leaked ${marker}`); checks++;
}
assert.equal(publicResult.reviews[0].processId, ''); assert.equal(publicResult.reviews[0].mine, false); checks += 2;
await call('updateProcess', request(`/api/processes/${interviewRecord.id}`, 'PATCH', { coordinator: 'New private coordinator' }), interviewRecord.id);
const snapshot = await call('listReviews', request('/api/reviews','GET',undefined,'b')); snapshot.reviews=snapshot.reviews.filter(x=>!x.mine);
assert.equal(snapshot.reviews[0].coordinator, entry.coordinator); checks++;
await call('updateReview', request(`/api/reviews/${review.id}`, 'PATCH', { comment: 'A deliberately edited synthetic public experience.' }, 'b'), review.id, 404);
await call('deleteReview', request(`/api/reviews/${review.id}`, 'DELETE', undefined, 'b'), review.id, 404);
await call('updateReview', request(`/api/reviews/${review.id}`, 'PATCH', { comment: 'A deliberately edited synthetic public experience.' }), review.id);
const refreshed = await call('listReviews', request('/api/reviews','GET',undefined,'b')); refreshed.reviews=refreshed.reviews.filter(x=>!x.mine);
assert.equal(refreshed.reviews[0].coordinator, 'New private coordinator'); checks++;

await call('deleteProcess',request('/api/processes','DELETE',undefined,'b'),other.process.id)
assert.equal((await call('listReviews',request('/api/reviews','GET',undefined,'b'))).unlocked,false)
await call('createReport', request('/api/reports', 'POST', { reviewId: review.id, reason: 'Synthetic report requiring moderator inspection.' }, 'b'), undefined, 201);
const ownReports = await call('listReports', request('/api/reports', 'GET', undefined, 'b'));
assert.equal(ownReports.reports.length, 1); checks++;
assert.equal(server.session(request('/api/session', 'GET', undefined, 'mod')).isModerator, true); checks++;
assert.notEqual(server.session(request('/api/session')).isModerator, true); checks++;
// Remaining moderator behavior is checked only when the implementation exports it.
if (server.resolveReport) {
  const reports = await call('listReports', request('/api/reports', 'GET', undefined, 'mod'));
  const reportId = reports.reports[0].id;
  await call('resolveReport', request(`/api/reports/${reportId}`, 'PATCH', { action: 'hide' }, 'b'), reportId, 403);
  await call('resolveReport', request(`/api/reports/${reportId}`, 'PATCH', { action: 'hide' }, 'mod'), reportId);
  const hidden = await call('listReviews', request('/api/reviews', 'GET', undefined, null));
  assert.equal(hidden.reviews.length, 0); checks++;
}
await call('deleteProcess', request(`/api/processes/${interviewRecord.id}`, 'DELETE'), interviewRecord.id);
const clean = await call('listProcesses', request('/api/processes'));
assert.equal(clean.processes.length, 0); checks++;
assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM reviews').get().n, 0); checks++;
assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM reports').get().n, 0); checks++;
const m=(actor,data,status=200)=>call('managers',request('/api/managers',data?'POST':'GET',data,actor),undefined,status)
const entryM={name:'Test Lead',company:'Test Employer',direct:true,vote:'Mixed',note:'Provided clear objectives each week.',clarity:'Usually',feedback:'Sometimes',autonomy:'Unsure',workload:'Rarely'}
await m(null,entryM,401)
await m('a',{...entryM,direct:false},400)
for(const actor of ['a','b','c'])await m(actor,entryM)
await m('a',entryM,409)
const second=request('/api/managers','POST',entryM,'alias')
second.headers.set('oai-authenticated-user-email','A@example.test')
await call('managers',second,undefined,409)
const queue=(await m('mod')).queue
assert.equal(queue.length,3);assert.ok(queue.every(r=>r.similar))
await m('b',{action:'approve',id:queue[0].id},403)
for(const item of queue){
 assert.equal((await m(null)).reviews.length,0)
 await m('mod',{action:'approve',id:item.id})
}
assert.equal((await m(null)).reviews.length,0)
assert.equal((await m('a')).mine.length,1)
assert.equal((await m('a')).reviews.length,0)
const contributor=await call('createProcess',request('/api/processes','POST',entry,'d'),undefined,201)
const shared=await call('createReview',request('/api/reviews','POST',{...reviewDraft,processId:contributor.process.id},'d'),undefined,201)
const pub=await m('d')
assert.equal(pub.reviews.length,3)
assert.ok(!JSON.stringify(pub).includes('synthetic-user'))
assert.equal(pub.queue.length,0)
await m('a',{action:'remove',id:(await m('a')).mine[0].id})
assert.equal((await m(null)).reviews.length,0)
assert.equal((await m('d')).reviews.length,0)
await call('deleteReview',request('/api/reviews','DELETE',undefined,'d'),shared.review.id)
assert.equal((await m('d')).unlocked,false)
sqlite.close();
console.log(`PASS: ${checks} backend assertions covering auth, ownership, public privacy, validation, review snapshots, and cleanup.`);
