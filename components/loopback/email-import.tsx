import { useEffect, useState, type ReactNode } from "react";
import type { Interview } from "@/lib/types";
import {
  GMAIL_FILTER,
  KIND_LABEL,
  SUBJECT_PHRASES,
  companyKey,
  matchProcess,
  type Confirmation,
  type ImportDraft,
} from "@/lib/email-import";
import { prettyDate } from "./data";
import { gmailScript } from "@/lib/gmail-script";
import {
  SelectAll,
  AddressPopup,
  CreateFilter,
  ForwardingSettings,
  SearchBar,
  VerifyBox,
} from "./gmail-pictures";

/** Gmail → Settings → Forwarding and POP/IMAP, where forwarding addresses are added. */
const GMAIL_FORWARDING = "https://mail.google.com/mail/u/0/#settings/fwdandpop";

type Pending = ImportDraft & { id: string; via: string; receivedAt: string };
interface Settings {
  ready: boolean;
  address: string;
  key: string;
  confirmation: Confirmation | null;
  forwardAll?: boolean;
  autoForwardAt?: string;
  imports: Pending[];
}
type Provider = "gmail" | "outlook" | "icloud" | "other";
const PROVIDERS: [Provider, string][] = [
  ["gmail", "Gmail"],
  ["outlook", "Outlook / Hotmail"],
  ["icloud", "iCloud"],
  ["other", "Yahoo, Zoho, Proton"],
];
const STORE = "loopback.import-setup.v1";
const gmailSearch = (query: string) =>
  "https://mail.google.com/mail/u/0/#search/" + encodeURIComponent(query);
const PAST_QUERY = GMAIL_FILTER + " newer_than:1y";
/** Applications the user emailed themselves, with a CV or cover letter attached. */
const SENT_QUERY =
  'in:sent has:attachment {filename:cv filename:resume "cover letter" "apply for" "application for" "my resume" "my cv"} newer_than:1y';

function guessProvider(email = ""): Provider {
  const domain = email.split("@")[1]?.toLowerCase() || "";
  if (/^(outlook|hotmail|live|msn)\./.test(domain)) return "outlook";
  if (/^(icloud|me|mac)\.com$/.test(domain)) return "icloud";
  if (/^(yahoo|ymail|rocketmail|zoho|zohomail|proton|protonmail|pm)\./.test(domain)) return "other";
  // Loopback sign-in is Google, so anything else is almost always Gmail or Google Workspace.
  return "gmail";
}

async function call<T>(path: string, method = "GET", data?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      (json as { error?: string }).error || "Something went wrong. Please try again.",
    );
  return json as T;
}

function Copy({ text, label, primary }: { text: string; label: string; primary?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={"button " + (primary ? "primary" : "ghost")}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        } catch {
          setDone(false);
        }
      }}
    >
      {done ? "Copied ✓" : label}
    </button>
  );
}
function Open({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="button primary" href={href} target="_blank" rel="noreferrer noopener">
      {children} ↗
    </a>
  );
}

interface Step {
  id: string;
  title: string;
  body: ReactNode;
  doneLabel: string;
}

function steps(
  provider: Provider,
  s: Settings,
  reopen: (id: string) => void,
  skip: () => void = () => {},
): Step[] {
  const copy = <Copy text={s.address} label="Copy my Loopback address" />;
  if (provider === "gmail")
    return [
      {
        id: "now",
        title: "Send your job emails to Loopback (1 minute)",
        body: (
          <>
            <p className="hint">
              No Gmail settings needed. You forward your job emails to your private Loopback
              address, like forwarding to a friend.
            </p>
            <ol className="import-clicks">
              <li>
                <Copy text={s.address} label="Copy my Loopback address" primary />
              </li>
              <li>
                <Open href={gmailSearch(PAST_QUERY)}>Open my job emails in Gmail</Open>
                <span className="hint"> Gmail opens with your job emails from the last year.</span>
              </li>
              <li>
                Tick the <b>small square box</b> at the top left, above the emails. This selects
                them all.
              </li>
              <li>
                Click the <b>⋮ three dots</b> in the same row, then <b>Forward as attachment</b>.
              </li>
              <li>
                Paste your address in <b>To</b> (Ctrl+V, or long-press → Paste) and click{" "}
                <b>Send</b>. More than 50 emails? Click <b>›</b> at the top right for the next page
                and repeat.
              </li>
            </ol>
            <SelectAll />
            {s.imports.length ? (
              <p className="import-ok">
                ✓ {s.imports.length} job email{s.imports.length === 1 ? "" : "s"} arrived. They are
                below for you to check.
              </p>
            ) : (
              <p className="hint waiting">
                <span className="spinner" aria-hidden /> Waiting for your emails. They show up here
                within a minute of sending.
              </p>
            )}
          </>
        ),
        doneLabel: "Next: make it automatic",
      },
      {
        id: "add",
        title: "Automatic, part 1: add your address in Gmail",
        body: (
          <>
            <ol className="import-clicks">
              <li>
                <Copy text={s.address} label="Copy my Loopback address" primary />
              </li>
              <li>
                <Open href={GMAIL_FORWARDING}>Open Gmail forwarding settings</Open>
                <span className="hint">
                  {" "}
                  Or in Gmail: ⚙ Settings → <b>See all settings</b> → <b>Forwarding and POP/IMAP</b>{" "}
                  tab. If you use more than one Google account, check it is the right one (top-right
                  picture).
                </span>
              </li>
              <li>
                In the <b>Forwarding</b> row, click <b>Add a forwarding address</b>.
              </li>
              <li>
                Paste your address (Ctrl+V, or long-press → Paste) and click <b>Next</b>, then{" "}
                <b>Proceed</b>, then <b>OK</b>.
              </li>
            </ol>
            <p className="import-warning">
              Keep <b>Disable forwarding</b> selected. Never choose{" "}
              <b>Forward a copy of incoming mail</b>: that sends all your email.
            </p>
            <p className="hint">
              <b>
                No Add a forwarding address button, or Gmail says You already have the forwarding
                address?
              </b>{" "}
              Gmail&apos;s forwarding screens are stuck for some accounts. Skip parts 1 to 3 and{" "}
              <button className="subtle-link" onClick={() => reopen("script")}>
                use the Loopback script (part 4)
              </button>
              : it needs no forwarding settings.
            </p>
            <ForwardingSettings />
            <AddressPopup address={s.address} />
            <p className="hint">
              <b>Gmail looks different, or there is no Add a forwarding address button?</b> You
              don&apos;t need this part to use Loopback. Your emails from step 1 are already in.
              Skip it and forward new job emails the same way (Forward as attachment) once a week.{" "}
              <button className="subtle-link" onClick={() => skip()}>
                Skip automatic setup
              </button>
            </p>
          </>
        ),
        doneLabel: "I've done this",
      },
      {
        id: "confirm",
        title: "Automatic, part 2: confirm it",
        body: s.confirmation ? (
          <>
            <ol className="import-clicks">
              {s.confirmation.code && (
                <li>
                  <Copy
                    text={s.confirmation.code}
                    label={`Copy code ${s.confirmation.code}`}
                    primary
                  />
                </li>
              )}
              <li>
                Go back to the Gmail forwarding page. A <b>Verify</b> box now shows under
                Forwarding; if it doesn&apos;t, reload the page.{" "}
                <Open href={GMAIL_FORWARDING}>Open it again</Open>
              </li>
              <li>
                Paste the code in the box next to <b>Verify</b>, then click <b>Verify</b>.
              </li>
            </ol>
            <VerifyBox address={s.address} code={s.confirmation.code} />
            {s.confirmation.link && (
              <p className="hint">
                Or{" "}
                <a href={s.confirmation.link} target="_blank" rel="noreferrer noopener">
                  confirm with Google&apos;s link
                </a>{" "}
                and click <b>Confirm</b> on the page that opens.
              </p>
            )}
            <p className="import-warning">
              After verifying, Gmail shows forwarding options again. Leave <b>Disable forwarding</b>{" "}
              selected: the filter in the next step does the forwarding.
            </p>
          </>
        ) : (
          <p className="hint waiting">
            <span className="spinner" aria-hidden /> Gmail sends Loopback a confirmation code. It
            appears here within a minute, with where to paste it.
          </p>
        ),
        doneLabel: s.confirmation ? "I've confirmed" : "Already confirmed",
      },
      {
        id: "filter",
        title: "Automatic, part 3: forward only new job emails",
        body: (
          <>
            <ol className="import-clicks">
              <li>
                <Open href={gmailSearch(GMAIL_FILTER)}>Open the job-email search in Gmail</Open>
              </li>
              <li>
                At the right end of the search box, click the <b>Show search options</b> icon.
              </li>
              <li>
                At the bottom of the panel, click <b>Create filter</b>.
              </li>
              <li>
                Tick <b>Forward it to</b> and choose your <b>lb-…@loopbackjobs.com</b> address.
              </li>
              <li>
                Click <b>Create filter</b>.
              </li>
            </ol>
            <p className="import-warning">
              Is <b>Forward it</b> greyed out, with only <b>Add forwarding address</b>? Gmail
              hasn&apos;t confirmed your Loopback address.{" "}
              <button className="subtle-link" onClick={() => reopen("confirm")}>
                Try the confirm step
              </button>{" "}
              or{" "}
              <button className="subtle-link" onClick={() => reopen("script")}>
                use the Loopback script (part 4)
              </button>
              .
            </p>
            {s.autoForwardAt ? (
              <p className="import-ok">✓ It works: a job email has already arrived through it.</p>
            ) : (
              <p className="hint">
                Loopback shows &quot;✓ It works&quot; here when the first job email arrives through
                the filter.
              </p>
            )}
            <SearchBar />
            <CreateFilter address={s.address} />
          </>
        ),
        doneLabel: "I've created the filter",
      },
      {
        id: "script",
        title: "Part 4, if Gmail won't forward: the Loopback script",
        body: (
          <>
            <p className="hint">
              Only if parts 1 to 3 didn&apos;t work. A small script in your own Google account
              checks for new job emails every 15 minutes and sends them to Loopback. Loopback never
              gets access to your mailbox. About 3 minutes, on a computer.
            </p>
            <ol className="import-clicks">
              <li>
                <Copy text={gmailScript(s.address)} label="Copy the Loopback script" primary />
              </li>
              <li>
                <Open href="https://script.new">Open a new Google script</Open>
                <span className="hint"> Sign in with the same Google account as your Gmail.</span>
              </li>
              <li>
                Click inside the code, press <b>Ctrl+A</b> (Mac: Cmd+A), then <b>Ctrl+V</b> to
                replace it with the Loopback script. Click the <b>💾 Save</b> icon.
              </li>
              <li>
                In the menu next to <b>▶ Run</b> at the top, choose <b>setup</b>, then click{" "}
                <b>▶ Run</b>.
              </li>
              <li>
                Click <b>Review permissions</b> and choose your account. Google warns that it
                hasn&apos;t verified the app: that&apos;s because it is your own script. Click{" "}
                <b>Advanced</b>, then <b>Go to Untitled project (unsafe)</b>, then <b>Allow</b>.
              </li>
            </ol>
            {s.autoForwardAt ? (
              <p className="import-ok">✓ It works: job emails are arriving automatically.</p>
            ) : (
              <p className="hint">
                Today&apos;s job emails arrive within a minute, and Loopback then shows &quot;✓
                Automatic forwarding works&quot;. To stop it later, open the script, click the ⏰
                Triggers icon and delete the trigger. The copies it sends show in your Sent folder.
              </p>
            )}
          </>
        ),
        doneLabel: "I've run the script",
      },
    ];
  if (provider === "outlook")
    return [
      {
        id: "filter",
        title: "Create one rule in Outlook",
        body: (
          <>
            <div className="actions">
              {copy}
              <Copy text={SUBJECT_PHRASES.join("\n")} label="Copy job phrases" />
              <Open href="https://outlook.live.com/mail/0/options/mail/rules">
                Open Outlook rules
              </Open>
            </div>
            <p className="hint">
              <b>Add new rule</b> → condition <b>Subject includes</b> (paste the phrases) → action{" "}
              <b>Redirect to</b> (paste your address) → <b>Save</b>.
            </p>
          </>
        ),
        doneLabel: "Done",
      },
    ];
  if (provider === "icloud")
    return [
      {
        id: "filter",
        title: "Create a rule in iCloud Mail",
        body: (
          <>
            <div className="actions">
              {copy}
              <Open href="https://www.icloud.com/mail">Open iCloud Mail</Open>
            </div>
            <p className="hint">
              Settings → <b>Rules</b> → <b>Add a rule</b>: subject contains &quot;application&quot;,
              forward to your address. Add a second rule for &quot;interview&quot;.
            </p>
          </>
        ),
        doneLabel: "Done",
      },
    ];
  return [
    {
      id: "filter",
      title: "Forward job emails when they arrive",
      body: (
        <>
          <div className="actions">{copy}</div>
          <p className="hint">
            Free Yahoo, Zoho and Proton accounts can&apos;t forward automatically. When a job email
            arrives, tap <b>Forward</b> and paste your address.
          </p>
        </>
      ),
      doneLabel: "Got it",
    },
  ];
}

function PastEmails({ provider, address }: { provider: Provider; address: string }) {
  return (
    <div className="import-past">
      <h3>Bring in your past job emails</h3>
      <div className="actions">
        <Copy text={address} label="Copy my Loopback address" />
        {provider === "gmail" && (
          <Open href={gmailSearch(PAST_QUERY)}>Open past job emails in Gmail</Open>
        )}
      </div>
      <p className="hint">
        {provider === "gmail" ? (
          <>
            Tick the box at the top to select them → <b>⋮ More</b> → <b>Forward as attachment</b> →
            paste your address → <b>Send</b>. Repeat for the next page.
          </>
        ) : provider === "outlook" ? (
          <>
            Search for &quot;application&quot; or &quot;interview&quot;, select the emails →{" "}
            <b>Forward</b> (Outlook attaches them) → paste your address → <b>Send</b>.
          </>
        ) : (
          <>Select your past job emails and forward them to your address.</>
        )}{" "}
        Up to 50 emails at a time.
      </p>
      <h3 className="import-past-sub">Applications you emailed yourself</h3>
      <p className="hint">
        Emails you sent with your CV are added too, with the person you wrote to as your HR contact.
        Your other sent emails are ignored.
      </p>
      <p className="hint">
        <b>From now on:</b> when you email an application, put your Loopback address in <b>Bcc</b>.
        The recruiter doesn&apos;t see it.
        {provider === "gmail" && (
          <>
            {" "}
            <b>Past ones:</b> open them below and forward them as attachments, as above.
          </>
        )}
      </p>
      {provider === "gmail" && (
        <div className="actions">
          <Open href={gmailSearch(SENT_QUERY)}>Open emails you sent with a CV</Open>
        </div>
      )}
    </div>
  );
}

/** Email import: setup, past emails and the review list. Signed-in users only. */
export default function EmailImport({
  email,
  records,
  onAccepted,
  notify,
}: {
  email?: string;
  records: Interview[];
  onAccepted: (processes: Interview[], created: number) => void;
  notify: (text: string, error?: boolean) => void;
}) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [consentOpen, setConsentOpen] = useState(false);
  const [consent, setConsent] = useState(false);
  const [progress, setProgress] = useState<{ provider: Provider; done: string[] }>({
    provider: guessProvider(email),
    done: [],
  });
  const [showSetup, setShowSetup] = useState(false);
  const [openStep, setOpenStep] = useState("");
  const [showPast, setShowPast] = useState(false);
  const [showButton, setShowButton] = useState(false);
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState("");
  const [renaming, setRenaming] = useState("");
  const [edits, setEdits] = useState<
    Record<string, { company: string; role: string; target: string }>
  >({});

  async function load() {
    try {
      setSettings(await call<Settings>("/api/imports"));
    } catch {
      setSettings(null);
    }
  }
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || "null");
      if (saved?.provider) setProgress(saved);
    } catch {}
    void load();
  }, []);
  const save = (next: { provider: Provider; done: string[] }) => {
    setProgress(next);
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
    } catch {}
  };
  // Re-open a setup step and every step after it.
  const reopen = (id: string) => {
    const all = settings ? steps(progress.provider, settings, reopen) : [];
    const from = all.findIndex((step) => step.id === id);
    const later = new Set(all.slice(from).map((step) => step.id));
    save({ ...progress, done: progress.done.filter((done) => !later.has(done)) });
    setOpenStep(id);
  };
  // Skip the optional automatic forwarding: every step counts as done.
  const skip = () => {
    const all = settings ? steps(progress.provider, settings, reopen) : [];
    save({ ...progress, done: all.map((step) => step.id) });
    setOpenStep("");
    setShowSetup(false);
  };
  const list = settings ? steps(progress.provider, settings, reopen, skip) : [];
  // Part 4 (the script) is only for when the filter could not be made.
  const next = list.find(
    (step) =>
      !progress.done.includes(step.id) &&
      !(step.id === "script" && progress.done.includes("filter")),
  );
  // Any step can be opened by clicking its title; otherwise the next one is open.
  const current = list.find((step) => step.id === openStep) || next;
  const automaticLeft =
    progress.provider === "gmail" &&
    !settings?.autoForwardAt &&
    !progress.done.includes("filter") &&
    !progress.done.includes("script");
  // Job emails arriving means forwarding works, so the setup steps are done.
  const arrived = Boolean(settings?.imports.length);
  const setupDone = Boolean(settings?.key) && (!next || arrived);
  // While waiting for Gmail's confirmation, check every 5 seconds.
  // On the first Gmail step, check every 5 seconds until the forwarded emails arrive.
  const waiting =
    (current?.id === "confirm" && !settings?.confirmation) ||
    (current?.id === "now" && !settings?.imports.length);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [waiting]);
  if (!settings) return null;

  async function change(action: "enable" | "reset" | "disable") {
    if (action === "disable" && !confirm("Turn off email import and delete waiting imports?"))
      return;
    setBusy(action);
    try {
      await call("/api/imports/address", "POST", { action, consent: action === "enable" });
      if (action !== "enable") save({ ...progress, done: [] });
      await load();
      notify(
        action === "enable"
          ? "Email import is on."
          : action === "reset"
            ? "New address created. Set up forwarding again with it."
            : "Email import is off. Delete the forwarding rule in your email too.",
      );
    } catch (error) {
      notify((error as Error).message, true);
    } finally {
      setBusy("");
    }
  }
  async function decide(item: Pending, action: "accept" | "dismiss") {
    setBusy(item.id);
    const edit = edits[item.id];
    try {
      const result = await call<{ process?: Interview; created?: boolean }>(
        `/api/imports/${item.id}`,
        "POST",
        action === "dismiss"
          ? { action }
          : {
              action,
              company: edit?.company ?? item.company,
              role: edit?.role ?? item.role,
              processId: edit?.target || undefined,
            },
      );
      if (result.process) {
        onAccepted([result.process], result.created ? 1 : 0);
        notify(
          result.created ? "Added to your applications." : `Updated ${result.process.company}.`,
        );
      }
      setEditing("");
      setSettings((s) => s && { ...s, imports: s.imports.filter((i) => i.id !== item.id) });
    } catch (error) {
      notify((error as Error).message, true);
    } finally {
      setBusy("");
    }
  }
  async function addAll(items: Pending[] = settings?.imports ?? [], label = "all") {
    setBusy(label);
    const corrections = Object.fromEntries(
      items
        .filter((item) => edits[item.id])
        .map((item) => [item.id, { company: edits[item.id].company, role: edits[item.id].role }]),
    );
    try {
      const result = await call<{
        added: number;
        created: number;
        updated: number;
        left: number;
        processes: Interview[];
      }>("/api/imports", "POST", {
        action: "accept-all",
        ids: items.map((item) => item.id),
        edits: corrections,
      });
      onAccepted(result.processes, result.created);
      notify(
        `Added ${result.added}: ${result.created} new, ${result.updated} updated.` +
          (result.left ? ` ${result.left} need a company name.` : ""),
      );
      await load();
    } catch (error) {
      notify((error as Error).message, true);
    } finally {
      setBusy("");
    }
  }

  async function clearAll() {
    if (!confirm("Remove every email waiting here? Your applications are not affected.")) return;
    setBusy("clear");
    try {
      await call("/api/imports", "POST", { action: "dismiss-all" });
      setSettings((s) => s && { ...s, imports: [] });
      notify("Cleared.");
    } catch (error) {
      notify((error as Error).message, true);
    } finally {
      setBusy("");
    }
  }

  // Not turned on yet.
  if (!settings.key)
    return (
      <section className="email-import" aria-label="Email import">
        <div className="email-import-head">
          <div>
            <h2>Fill your tracker from your email</h2>
            <p>Applications, interviews, rejections and offers are added for you.</p>
          </div>
          {!consentOpen && (
            <button className="button primary" onClick={() => setConsentOpen(true)}>
              Set up
            </button>
          )}
        </div>
        {consentOpen && (
          <div className="email-import-consent">
            <ul>
              <li>Loopback never gets into your mailbox. You forward only job emails to it.</li>
              <li>It keeps the company, role, date and outcome. Not the email itself.</li>
              <li>Nothing is added until you check it, and nothing is shared.</li>
            </ul>
            <label className="email-import-check">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              I agree
            </label>
            <div className="actions">
              <button
                className="button primary"
                disabled={!consent || busy === "enable"}
                onClick={() => change("enable")}
              >
                Continue
              </button>
              <button className="button ghost" onClick={() => setConsentOpen(false)}>
                Not now
              </button>
            </div>
            <p className="hint">
              <a href="/privacy">Full details in the privacy policy</a>
            </p>
          </div>
        )}
      </section>
    );

  const providerName = PROVIDERS.find(([id]) => id === progress.provider)?.[1];
  const pending = settings.imports;
  const valueOf = (item: Pending) =>
    edits[item.id] ?? { company: item.company, role: item.role, target: "" };
  const ready = pending.filter((item) => valueOf(item).company.trim()).length;
  // One block per company, newest activity first; emails without a company go last.
  const groupMap = new Map<string, Pending[]>();
  for (const item of pending) {
    const key = companyKey(valueOf(item).company) || "unknown";
    groupMap.set(key, [...(groupMap.get(key) ?? []), item]);
  }
  const groups = [...groupMap.entries()]
    .map(([key, items]) => {
      const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
      return {
        key,
        name: key === "unknown" ? "Company not found" : valueOf(sorted[0]).company.trim(),
        items: sorted,
        first: sorted[0]?.date ?? "",
        last: sorted.at(-1)?.date ?? "",
      };
    })
    .sort((a, b) =>
      a.key === "unknown" || b.key === "unknown"
        ? Number(a.key === "unknown") - Number(b.key === "unknown")
        : b.last.localeCompare(a.last),
    );

  return (
    <section className="email-import" aria-label="Email import">
      {settings.forwardAll && (
        <div className="import-warning import-alert" role="alert">
          <b>It looks like all your email is being forwarded to Loopback.</b> Loopback drops
          anything that isn&apos;t about a job and keeps none of it, but please turn this off: open{" "}
          <a
            href="https://mail.google.com/mail/u/0/#settings/fwdandpop"
            target="_blank"
            rel="noreferrer noopener"
          >
            Gmail forwarding settings
          </a>
          , select <b>Disable forwarding</b> and click <b>Save Changes</b>. Use the job-email filter
          instead.
        </div>
      )}
      {!settings.ready ? (
        <p>Email import is being switched on. Please check back shortly.</p>
      ) : !setupDone || showSetup ? (
        <>
          <div className="email-import-head">
            <div>
              <h2>Connect your {providerName}</h2>
              <p>
                {progress.provider === "gmail"
                  ? "Step 1 brings in your job emails in a minute. The parts after it make it automatic and are optional. Use a computer."
                  : list.length === 1
                    ? "One step, about 2 minutes."
                    : `${list.length} steps, about 3 minutes.`}
              </p>
            </div>
            {setupDone && (
              <button className="button ghost" onClick={() => setShowSetup(false)}>
                Close
              </button>
            )}
          </div>
          <ol className="import-wizard">
            {list.map((step, index) => {
              const done = progress.done.includes(step.id);
              const active = step === current;
              return (
                <li key={step.id} className={done ? "done" : active ? "active" : "later"}>
                  <button
                    className="import-wizard-title"
                    aria-expanded={active}
                    onClick={() => setOpenStep(active ? "" : step.id)}
                  >
                    <span className="import-wizard-num">{done ? "✓" : index + 1}</span>
                    {step.title}
                  </button>
                  {active && (
                    <div className="import-wizard-body">
                      {step.body}
                      {
                        <button
                          className="button ghost"
                          onClick={() => {
                            save({ ...progress, done: [...progress.done, step.id] });
                            setOpenStep("");
                            // The last step opens the past-emails help right away.
                            if (index === list.length - 1) setShowPast(true);
                          }}
                        >
                          {step.doneLabel}
                        </button>
                      }
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          <p className="hint">
            Not using {providerName}?{" "}
            {PROVIDERS.filter(([id]) => id !== progress.provider).map(([id, name], i) => (
              <span key={id}>
                {i > 0 && " · "}
                <button className="subtle-link" onClick={() => save({ provider: id, done: [] })}>
                  {name}
                </button>
              </span>
            ))}
          </p>
        </>
      ) : (
        <div className="email-import-head">
          <div>
            <h2>
              Email import is on
              {pending.length > 0 && (
                <span className="email-import-count">{pending.length} to check</span>
              )}
            </h2>
            <p>
              {pending.length
                ? "Check them, then add them to your applications."
                : "New job emails will appear here."}
            </p>
            {settings.autoForwardAt ? (
              <p className="import-ok">
                ✓ Automatic forwarding works. New job emails arrive by themselves.
              </p>
            ) : (
              progress.provider === "gmail" && (
                <p className="hint">
                  Not automatic yet: new job emails arrive only when you forward them.
                </p>
              )
            )}
          </div>
          <div className="actions">
            {automaticLeft && (
              <button
                className="button ghost"
                onClick={() => {
                  setOpenStep(
                    list.find((step) => step.id !== "now" && !progress.done.includes(step.id))
                      ?.id || "add",
                  );
                  setShowSetup(true);
                }}
              >
                Make it automatic
              </button>
            )}
            <button className="button ghost" onClick={() => setShowPast(!showPast)}>
              Import past emails
            </button>
          </div>
        </div>
      )}

      {settings.ready && setupDone && showPast && !showSetup && (
        <PastEmails provider={progress.provider} address={settings.address} />
      )}

      {pending.length > 0 && (
        <div className="import-review">
          <div className="import-review-head">
            <p>
              <b>{pending.length} job emails</b> from {groups.length}{" "}
              {groups.length === 1 ? "company" : "companies"}. Check the names, then add them. You
              can still edit any entry later in your tracker.
            </p>
            <div className="actions">
              {ready > 0 && (
                <button
                  className="button primary"
                  disabled={busy === "all"}
                  onClick={() => addAll()}
                >
                  {ready === pending.length ? `Add all ${ready}` : `Add ${ready} ready`}
                </button>
              )}
              <button className="button ghost" disabled={busy === "clear"} onClick={clearAll}>
                Clear all
              </button>
            </div>
          </div>
          {groups.map((group) => {
            const groupReady = group.items.filter((item) => valueOf(item).company.trim());
            return (
              <section key={group.key} className="import-group" aria-label={group.name}>
                <div className="import-group-head">
                  <div>
                    <h3>{group.name}</h3>
                    <span className="email-import-meta">
                      {group.items.length} email{group.items.length === 1 ? "" : "s"}
                      {group.first && <> · {prettyDate(group.first)}</>}
                      {group.last && group.last !== group.first && (
                        <> to {prettyDate(group.last)}</>
                      )}
                    </span>
                  </div>
                  <div className="actions">
                    {group.items.length > 1 && (
                      <button
                        className="button ghost"
                        onClick={() => setRenaming(renaming === group.key ? "" : group.key)}
                      >
                        Rename
                      </button>
                    )}
                    {groupReady.length > 0 && (
                      <button
                        className="button primary"
                        disabled={busy === group.key}
                        onClick={() => addAll(groupReady, group.key)}
                      >
                        {group.items.length === 1 ? "Add" : `Add ${groupReady.length}`}
                      </button>
                    )}
                  </div>
                </div>
                {renaming === group.key && (
                  <label className="import-rename">
                    Company name for all {group.items.length}
                    <input
                      defaultValue={group.name}
                      maxLength={160}
                      onChange={(e) =>
                        setEdits((all) => {
                          const next = { ...all };
                          for (const item of group.items)
                            next[item.id] = { ...valueOf(item), company: e.target.value };
                          return next;
                        })
                      }
                      onBlur={() => setRenaming("")}
                    />
                  </label>
                )}
                <ul className="email-import-list">
                  {group.items.map((item) => {
                    const edit = valueOf(item);
                    const guess = matchProcess(records, { ...item, ...edit });
                    const set = (change: Partial<typeof edit>) =>
                      setEdits((all) => ({ ...all, [item.id]: { ...edit, ...change } }));
                    const open = editing === item.id || !edit.company.trim();
                    return (
                      <li key={item.id} className={"email-import-item kind-" + item.kind}>
                        <div className="email-import-row">
                          <div className="email-import-summary">
                            <span className="email-import-date">{prettyDate(item.date)}</span>{" "}
                            <span className="email-import-kind">{KIND_LABEL[item.kind]}</span>
                            {item.outgoing ? (
                              <span className="from-tag you">Sent by you</span>
                            ) : (
                              item.automated !== undefined && (
                                <span
                                  className={"from-tag " + (item.automated ? "auto" : "person")}
                                >
                                  {item.automated ? "Automated" : item.person || "Person"}
                                </span>
                              )
                            )}
                            <span className="email-import-meta">
                              {edit.role || "Role not stated"}
                              {item.agency ? ` · via ${item.agency}` : ""} ·{" "}
                              {guess
                                ? `updates ${guess.role}`
                                : item.kind !== "applied" &&
                                    group.items.some(
                                      (other) =>
                                        other.kind === "applied" && other.date <= item.date,
                                    )
                                  ? "goes with the application above"
                                  : "new application"}
                            </span>
                          </div>
                          <div className="actions">
                            <button
                              className="button ghost"
                              onClick={() => setEditing(editing === item.id ? "" : item.id)}
                            >
                              Edit
                            </button>
                            <button
                              className="button ghost"
                              aria-label="Dismiss"
                              title="Dismiss"
                              disabled={busy === item.id}
                              onClick={() => decide(item, "dismiss")}
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                        {open && (
                          <div className="email-import-fields">
                            <p className="email-import-subject">&quot;{item.subject}&quot;</p>
                            <label>
                              Company
                              <input
                                value={edit.company}
                                maxLength={160}
                                onChange={(e) => set({ company: e.target.value })}
                              />
                            </label>
                            <label>
                              Role
                              <input
                                value={edit.role}
                                maxLength={160}
                                placeholder="Not stated"
                                onChange={(e) => set({ role: e.target.value })}
                              />
                            </label>
                            <label>
                              Add to
                              <select
                                value={edit.target}
                                onChange={(e) => set({ target: e.target.value })}
                              >
                                <option value="">
                                  {guess ? `${guess.company} · ${guess.role}` : "New application"}
                                </option>
                                <option value="new">New application</option>
                                {records
                                  .filter((r) => r.id !== guess?.id)
                                  .slice(0, 200)
                                  .map((r) => (
                                    <option key={r.id} value={r.id}>
                                      {r.company} · {r.role}
                                    </option>
                                  ))}
                              </select>
                            </label>
                            <button
                              className="button primary"
                              disabled={busy === item.id || !edit.company.trim()}
                              onClick={() => decide(item, "accept")}
                            >
                              Add this one
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {settings.ready && setupDone && !showSetup && (
        <p className="hint email-import-footer">
          <button className="subtle-link" onClick={() => setShowSetup(true)}>
            Setup
          </button>{" "}
          ·{" "}
          <button className="subtle-link" onClick={() => setShowButton(!showButton)}>
            Send to Loopback button
          </button>{" "}
          ·{" "}
          <button className="subtle-link" disabled={!!busy} onClick={() => change("reset")}>
            New address
          </button>{" "}
          ·{" "}
          <button className="subtle-link" disabled={!!busy} onClick={() => change("disable")}>
            Turn off
          </button>
        </p>
      )}
      {showButton && setupDone && !showSetup && (
        <div className="import-past">
          <h3>Send to Loopback button (Outlook)</h3>
          <div className="actions">
            <Copy text={settings.key} label="Copy my key" />
            <Copy
              text={
                (typeof location === "undefined" ? "" : location.origin) +
                "/addins/outlook/manifest.xml"
              }
              label="Copy add-in link"
            />
            <Open href="https://aka.ms/olksideload">Open Outlook add-ins</Open>
          </div>
          <p className="hint">
            <b>My add-ins</b> → <b>Add a custom add-in</b> → <b>Add from URL</b> → paste the link.
            Then open any job email → <b>Send to Loopback</b> → paste your key once. The Gmail
            button is waiting for Google&apos;s review.
          </p>
        </div>
      )}
    </section>
  );
}
