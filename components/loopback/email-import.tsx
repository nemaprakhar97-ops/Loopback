import { useEffect, useState } from "react";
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
type Provider = "gmail" | "outlook" | "icloud" | "other" | "button";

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

function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="button ghost"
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
      {done ? "Copied" : label}
    </button>
  );
}

const MANIFEST = "/addins/outlook/manifest.xml";

function Guide({ address, provider }: { address: string; provider: Provider }) {
  if (provider === "button")
    return (
      <ol className="import-steps">
        <li>
          <b>Outlook</b> (outlook.com, new Outlook, Windows and Mac): open{" "}
          <a href="https://aka.ms/olksideload" target="_blank" rel="noreferrer">
            Outlook → Add-ins
          </a>
          , choose <b>My add-ins</b> → <b>Custom add-ins</b> → <b>Add a custom add-in</b> →{" "}
          <b>Add from URL</b>, and paste this address:
          <pre className="import-query">
            {typeof location === "undefined" ? MANIFEST : location.origin + MANIFEST}
          </pre>
          <Copy
            text={typeof location === "undefined" ? MANIFEST : location.origin + MANIFEST}
            label="Copy add-in address"
          />
        </li>
        <li>
          Open any recruitment email, click <b>Apps</b> (or the <b>⋯</b> menu) →{" "}
          <b>Send to Loopback</b>, paste your Loopback key once, then press <b>Send this email</b>.
        </li>
        <li>
          <b>Gmail</b>: the Send to Loopback button is waiting for Google's review. Until then, use
          the Gmail filter, or forward an email by hand.
        </li>
      </ol>
    );
  if (provider === "gmail")
    return (
      <ol className="import-steps">
        <li>
          On a computer, open{" "}
          <a
            href="https://mail.google.com/mail/u/0/#settings/fwdandpop"
            target="_blank"
            rel="noreferrer"
          >
            Gmail → Settings → Forwarding and POP/IMAP
          </a>
          , click <b>Add a forwarding address</b>, paste your Loopback address and click <b>Next</b>{" "}
          → <b>Proceed</b>. Leave forwarding itself <b>disabled</b>: only the filter below forwards.
        </li>
        <li>
          Gmail sends Loopback a confirmation. Come back here: the code and link appear above within
          a minute. Click the link (or paste the code in Gmail) to confirm.
        </li>
        <li>
          Copy the search below, paste it into Gmail's search bar, click the{" "}
          <b>Show search options</b> icon at the right of the search bar, then <b>Create filter</b>.
          Tick <b>Forward it to</b>, choose your Loopback address and click <b>Create filter</b>.
          <pre className="import-query">{GMAIL_FILTER}</pre>
          <Copy text={GMAIL_FILTER} label="Copy Gmail search" />
        </li>
      </ol>
    );
  if (provider === "outlook")
    return (
      <ol className="import-steps">
        <li>
          Open{" "}
          <a
            href="https://outlook.live.com/mail/0/options/mail/rules"
            target="_blank"
            rel="noreferrer"
          >
            Outlook → Settings → Mail → Rules
          </a>{" "}
          and click <b>Add new rule</b>. Name it "Loopback".
        </li>
        <li>
          Condition: <b>Subject includes</b>. Add each phrase below as a separate entry.
          <pre className="import-query">{SUBJECT_PHRASES.join("\n")}</pre>
          <Copy text={SUBJECT_PHRASES.join("\n")} label="Copy phrases" />
        </li>
        <li>
          Action: <b>Redirect to</b> your Loopback address. Click <b>Save</b>. Microsoft may ask you
          to confirm with two-step verification.
        </li>
        <li>
          Work or college Microsoft 365 accounts often block forwarding. Use the Send to Loopback
          button or forward emails by hand instead.
        </li>
      </ol>
    );
  if (provider === "icloud")
    return (
      <ol className="import-steps">
        <li>
          Open{" "}
          <a href="https://www.icloud.com/mail" target="_blank" rel="noreferrer">
            iCloud Mail
          </a>
          , click the <b>settings</b> icon → <b>Rules</b> → <b>Add a rule</b>.
        </li>
        <li>
          If a message <b>has a subject containing</b> "application", then <b>forward to</b> your
          Loopback address. Add a second rule for "interview". iCloud allows one condition per rule.
        </li>
      </ol>
    );
  return (
    <ol className="import-steps">
      <li>
        Yahoo, Zoho and Proton no longer forward automatically on their free plans. Forward a
        recruitment email by hand to <b>{address || "your Loopback address"}</b> whenever one
        arrives. It takes two taps on a phone.
      </li>
      <li>
        On a paid plan, create a filter that forwards emails whose subject mentions your
        application.
      </li>
    </ol>
  );
}

/** Email import: setup, forwarding confirmation and the review queue. Signed-in users only. */
export default function EmailImport({
  records,
  onAccepted,
  notify,
}: {
  records: Interview[];
  onAccepted: (process: Interview, created: boolean) => void;
  notify: (text: string, error?: boolean) => void;
}) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [open, setOpen] = useState(false);
  const [consent, setConsent] = useState(false);
  const [provider, setProvider] = useState<Provider>("gmail");
  const [busy, setBusy] = useState("");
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
    void load();
  }, []);
  if (!settings) return null;
  const enabled = Boolean(settings.key);

  async function change(action: "enable" | "reset" | "disable") {
    if (action === "disable" && !confirm("Turn off email import and delete waiting imports?"))
      return;
    setBusy(action);
    try {
      await call("/api/imports/address", "POST", { action, consent: action === "enable" });
      await load();
      if (action === "enable") setOpen(true);
      notify(
        action === "enable"
          ? "Email import is on. Follow the steps to connect your inbox."
          : action === "reset"
            ? "New address created. Update your forwarding rule to use it."
            : "Email import is off. Remember to delete the forwarding rule in your email.",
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
        onAccepted(result.process, Boolean(result.created));
        notify(
          result.created ? "Added to your applications." : `Updated ${result.process.company}.`,
        );
      }
      setSettings((s) => s && { ...s, imports: s.imports.filter((i) => i.id !== item.id) });
    } catch (error) {
      notify((error as Error).message, true);
    } finally {
      setBusy("");
    }
  }
  async function confirmed() {
    await call("/api/imports", "DELETE", {}).catch(() => undefined);
    setSettings((s) => s && { ...s, confirmation: null });
  }

  if (!enabled)
    return (
      <section className="email-import" aria-label="Email import">
        <div className="email-import-head">
          <div>
            <h2>Import recruitment emails</h2>
            <p>
              Application confirmations, interview invites, rejections and offers fill in your
              tracker, so you don't have to type them.
            </p>
          </div>
          {!open && (
            <button className="button primary" onClick={() => setOpen(true)}>
              Set up
            </button>
          )}
        </div>
        {open && (
          <div className="email-import-consent">
            <h3>What Loopback reads and keeps</h3>
            <ul>
              <li>
                Loopback never gets access to your mailbox. You create a rule in your own email that
                forwards only recruitment emails to a private Loopback address. You can see and
                delete that rule at any time.
              </li>
              <li>
                Each forwarded email is read once, in memory. Loopback keeps only the facts:
                company, role, job portal, the type of email and its date. The email itself is not
                stored.
              </li>
              <li>Emails that are not about a job application are dropped without being kept.</li>
              <li>
                Nothing enters your tracker until you add it. Imports you don't review are deleted
                after 30 days. Nothing is shared with anyone.
              </li>
            </ul>
            <label className="email-import-check">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              I understand and want to turn on email import.
            </label>
            <div className="actions">
              <button
                className="button primary"
                disabled={!consent || busy === "enable"}
                onClick={() => change("enable")}
              >
                Turn on email import
              </button>
              <button className="button ghost" onClick={() => setOpen(false)}>
                Not now
              </button>
            </div>
          </div>
        )}
      </section>
    );

  return (
    <section className="email-import" aria-label="Email import">
      <div className="email-import-head">
        <div>
          <h2>
            Email import
            {settings.imports.length > 0 && (
              <span className="email-import-count">{settings.imports.length} to review</span>
            )}
          </h2>
          <p>
            {settings.imports.length
              ? "Check each one, then add it to your tracker."
              : "Nothing waiting. New recruitment emails appear here."}
          </p>
        </div>
        <button className="button ghost" onClick={() => setOpen(!open)}>
          {open ? "Hide setup" : "Setup and address"}
        </button>
      </div>

      {settings.confirmation && (
        <div className="email-import-confirm">
          <p>
            <b>{settings.confirmation.provider}</b> sent a forwarding confirmation.
            {settings.confirmation.code && (
              <>
                {" "}
                Code: <code>{settings.confirmation.code}</code>
              </>
            )}
          </p>
          <div className="actions">
            {settings.confirmation.link && (
              <a
                className="button primary"
                href={settings.confirmation.link}
                target="_blank"
                rel="noreferrer noopener"
              >
                Confirm forwarding
              </a>
            )}
            <button className="button ghost" onClick={confirmed}>
              Done
            </button>
          </div>
        </div>
      )}

      {open && (
        <div className="email-import-setup">
          {settings.ready ? (
            <p className="email-import-address">
              Your private address: <code>{settings.address}</code>{" "}
              <Copy text={settings.address} label="Copy address" />
            </p>
          ) : (
            <p className="email-import-address">
              Your private forwarding address will appear here once Loopback's email domain is live.
              Until then, nothing can be forwarded.
            </p>
          )}
          <p className="email-import-address">
            Your Loopback key, for the Send to Loopback button: <code>{settings.key}</code>{" "}
            <Copy text={settings.key} label="Copy key" />
          </p>
          <div className="tab-group" role="tablist">
            {(
              [
                ["gmail", "Gmail"],
                ["outlook", "Outlook / Hotmail"],
                ["icloud", "iCloud"],
                ["other", "Yahoo, Zoho, Proton"],
                ["button", "Send to Loopback button"],
              ] as const
            ).map(([id, name]) => (
              <button
                key={id}
                role="tab"
                aria-selected={provider === id}
                className={"tab " + (provider === id ? "active" : "")}
                onClick={() => setProvider(id)}
              >
                {name}
              </button>
            ))}
          </div>
          <Guide address={settings.address} provider={provider} />
          <p className="email-import-small">
            Keep this address and key private. Anyone who has them can add emails to your review
            list, but cannot read anything.{" "}
            <button className="subtle-link" disabled={!!busy} onClick={() => change("reset")}>
              Get a new address
            </button>{" "}
            ·{" "}
            <button className="subtle-link" disabled={!!busy} onClick={() => change("disable")}>
              Turn off email import
            </button>
          </p>
        </div>
      )}

      {settings.imports.length > 0 && (
        <ul className="email-import-list">
          {settings.imports.map((item) => {
            const edit = edits[item.id] ?? { company: item.company, role: item.role, target: "" };
            const guess = matchProcess(records, { ...item, company: edit.company });
            const set = (change: Partial<typeof edit>) =>
              setEdits((all) => ({ ...all, [item.id]: { ...edit, ...change } }));
            return (
              <li key={item.id} className={"email-import-item kind-" + item.kind}>
                <div className="email-import-meta">
                  <span className="email-import-kind">{KIND_LABEL[item.kind]}</span>
                  <span>{prettyDate(item.date)}</span>
                  <span>{item.portal || item.senderDomain}</span>
                </div>
                <p className="email-import-subject">{item.subject}</p>
                <div className="email-import-fields">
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
                        {guess
                          ? `${guess.company} · ${guess.role} (best match)`
                          : "New application"}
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
                <div className="actions">
                  <button
                    className="button primary"
                    disabled={busy === item.id || !edit.company.trim()}
                    onClick={() => decide(item, "accept")}
                  >
                    Add to tracker
                  </button>
                  <button
                    className="button ghost"
                    disabled={busy === item.id}
                    onClick={() => decide(item, "dismiss")}
                  >
                    Dismiss
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
