import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";

// Runs the generated Apps Script against fake Gmail objects. All emails are synthetic.
const transpile = (source) =>
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
const dataUrl = (source) => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const lib = transpile(await readFile(new URL("./email-import.ts", import.meta.url), "utf8"));
const { classifyEmail } = await import(dataUrl(lib));
const script = transpile(await readFile(new URL("./gmail-script.ts", import.meta.url), "utf8"))
  .replace(/^import .*$/m, "")
  .replace(/^export /gm, "");
const { gmailScript, SCRIPT_MARK } = await import(
  dataUrl(lib + "\n" + script.replace(/^export /gm, "") + "\nexport { gmailScript, SCRIPT_MARK };")
);

function fakeGoogle(messages) {
  const sent = [];
  const props = new Map();
  const triggers = [];
  let lastQuery = "";
  const context = {
    Date,
    Math,
    String,
    Number,
    ScriptApp: {
      getProjectTriggers: () => [...triggers],
      deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1),
      newTrigger: (fn) => ({
        timeBased: () => ({
          everyMinutes: (n) => ({ create: () => triggers.push({ fn, n }) }),
        }),
      }),
    },
    PropertiesService: {
      getUserProperties: () => ({
        getProperty: (k) => (props.has(k) ? props.get(k) : null),
        setProperty: (k, v) => props.set(k, v),
      }),
    },
    GmailApp: {
      search: (query) => {
        lastQuery = query;
        return [{ getMessages: () => messages }];
      },
      sendEmail: (to, subject, body) => sent.push({ to, subject, body }),
    },
  };
  return { context, sent, triggers, props, query: () => lastQuery };
}
const message = (from, subject, body, date, trash = false) => ({
  getFrom: () => from,
  getSubject: () => subject,
  getPlainBody: () => body,
  getDate: () => date,
  getTo: () => "me@example.test",
  isInTrash: () => trash,
});

test("the script sends new job emails in a form Loopback reads", () => {
  const address = "lb-abcdefgh2345@loopbackjobs.com";
  const recent = new Date(Date.now() - 3600000);
  const google = fakeGoogle([
    message(
      "Talent <talent@brightlabs.example.test>",
      "Interview invitation",
      "We would like to invite you for an interview for the Data Analyst role at Bright Labs.",
      recent,
    ),
    message("Old <old@example.test>", "Application received", "Old", new Date(Date.now() - 9e8)),
    message("Bin <bin@example.test>", "Application received", "Trash", recent, true),
  ]);
  vm.createContext(google.context);
  vm.runInContext(gmailScript(address), google.context);
  vm.runInContext("setup()", google.context);
  assert.deepEqual(google.triggers, [{ fn: "sendJobEmails", n: 15 }]);
  assert.match(google.query(), /after:\d{10}/);
  assert.ok(google.query().includes(`-to:${address}`));
  assert.equal(google.sent.length, 1);
  const [mail] = google.sent;
  assert.equal(mail.to, address);
  assert.ok(mail.body.startsWith(SCRIPT_MARK));
  const draft = classifyEmail(
    { from: "Me <me@example.test>", subject: mail.subject, text: mail.body, date: "" },
    new Date(),
  );
  assert.equal(draft.kind, "interview");
  assert.equal(draft.company, "Bright Labs");
  // Running setup again keeps one timer and does not resend.
  vm.runInContext("setup()", google.context);
  assert.equal(google.triggers.length, 1);
  assert.equal(google.sent.length, 1);
});

test("the address is embedded safely", () => {
  const code = gmailScript('lb-x"; alert(1); "@loopbackjobs.com');
  assert.ok(code.includes('var LOOPBACK = "lb-x\\"; alert(1); \\"@loopbackjobs.com";'));
});
