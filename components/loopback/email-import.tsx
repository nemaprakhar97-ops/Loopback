import { useEffect, useState, type ReactNode } from "react";
import type { Interview } from "@/lib/types";
import {
  GMAIL_FILTER,
  KIND_LABEL,
  SUBJECT_PHRASES,
  matchProcess,
  type Confirmation,
  type ImportDraft,
} from "@/lib/email-import";
import { prettyDate } from "./data";

type Pending = ImportDraft & { id: string; via: string; receivedAt: string };
interface Settings {
  ready: boolean;
  address: string;
  key: string;
  confirmation: Confirmation | null;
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

function steps(provider: Provider, s: Settings): Step[] {
  const copy = <Copy text={s.address} label="Copy my Loopback address" />;
  if (provider === "gmail")
    return [
      {
        id: "add",
        title: "Add Loopback to Gmail",
        body: (
          <>
            <div className="actions">
              {copy}
              <Open href="https://mail.google.com/mail/u/0/#settings/fwdandpop">Open Gmail</Open>
            </div>
            <p className="hint">
              Click <b>Add a forwarding address</b>, paste, then <b>Next</b> and <b>Proceed</b>.
            </p>
          </>
        ),
        doneLabel: "Done",
      },
      {
        id: "confirm",
        title: "Confirm it",
        body: s.confirmation ? (
          <>
            <div className="actions">
              {s.confirmation.link ? (
                <Open href={s.confirmation.link}>Confirm in Gmail</Open>
              ) : (
                <Copy
                  text={s.confirmation.code}
                  label={`Copy code ${s.confirmation.code}`}
                  primary
                />
              )}
            </div>
            <p className="hint">Then come back here.</p>
          </>
        ) : (
          <p className="hint waiting">
            <span className="spinner" aria-hidden /> Waiting for Gmail&apos;s confirmation email.
            This takes up to a minute.
          </p>
        ),
        doneLabel: s.confirmation ? "I've confirmed" : "Already confirmed",
      },
      {
        id: "filter",
        title: "Forward new job emails automatically",
        body: (
          <>
            <div className="actions">
              <Open href={gmailSearch(GMAIL_FILTER)}>Open the filter in Gmail</Open>
            </div>
            <p className="hint">
              Click the <b>filter icon</b> at the right end of the search bar → <b>Create filter</b>{" "}
              → tick <b>Forward it to</b> → <b>Create filter</b>.
            </p>
          </>
        ),
        doneLabel: "Done",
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
  const [showPast, setShowPast] = useState(false);
  const [showButton, setShowButton] = useState(false);
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState("");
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
  const list = settings ? steps(progress.provider, settings) : [];
  const current = list.find((step) => !progress.done.includes(step.id));
  const setupDone = Boolean(settings?.key) && !current;
  // While waiting for Gmail's confirmation, check every 5 seconds.
  const waiting = current?.id === "confirm" && !settings?.confirmation;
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
  async function addAll() {
    setBusy("all");
    try {
      const result = await call<{
        added: number;
        created: number;
        updated: number;
        left: number;
        processes: Interview[];
      }>("/api/imports", "POST", { action: "accept-all" });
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
  const ready = pending.filter((item) => (edits[item.id]?.company ?? item.company).trim()).length;

  return (
    <section className="email-import" aria-label="Email import">
      {!settings.ready ? (
        <p>Email import is being switched on. Please check back shortly.</p>
      ) : !setupDone || showSetup ? (
        <>
          <div className="email-import-head">
            <div>
              <h2>Connect your {providerName}</h2>
              <p>
                {list.length === 1 ? "One step" : `${list.length} short steps`}, about 2 minutes.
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
                  <div className="import-wizard-title">
                    <span className="import-wizard-num">{done ? "✓" : index + 1}</span>
                    {step.title}
                  </div>
                  {active && (
                    <div className="import-wizard-body">
                      {step.body}
                      {
                        <button
                          className="button ghost"
                          onClick={() => {
                            save({ ...progress, done: [...progress.done, step.id] });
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
          </div>
          <div className="actions">
            <button className="button ghost" onClick={() => setShowPast(!showPast)}>
              Import past emails
            </button>
            {ready > 1 && (
              <button className="button primary" disabled={busy === "all"} onClick={addAll}>
                Add all {ready}
              </button>
            )}
          </div>
        </div>
      )}

      {settings.ready && setupDone && showPast && !showSetup && (
        <PastEmails provider={progress.provider} address={settings.address} />
      )}

      {pending.length > 0 && (
        <ul className="email-import-list">
          {pending.map((item) => {
            const edit = edits[item.id] ?? { company: item.company, role: item.role, target: "" };
            const guess = matchProcess(records, { ...item, company: edit.company });
            const set = (change: Partial<typeof edit>) =>
              setEdits((all) => ({ ...all, [item.id]: { ...edit, ...change } }));
            const open = editing === item.id || !edit.company.trim();
            return (
              <li key={item.id} className={"email-import-item kind-" + item.kind}>
                <div className="email-import-row">
                  <div className="email-import-summary">
                    <span className="email-import-kind">{KIND_LABEL[item.kind]}</span>{" "}
                    <b>{edit.company || "Company not found"}</b>
                    {edit.role && <> · {edit.role}</>}
                    <span className="email-import-meta">
                      {prettyDate(item.date)} ·{" "}
                      {guess ? `updates ${guess.company}` : "new application"}
                    </span>
                  </div>
                  <div className="actions">
                    <button
                      className="button primary"
                      disabled={busy === item.id || !edit.company.trim()}
                      onClick={() => decide(item, "accept")}
                    >
                      Add
                    </button>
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
                      <select value={edit.target} onChange={(e) => set({ target: e.target.value })}>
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
                  </div>
                )}
              </li>
            );
          })}
        </ul>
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
