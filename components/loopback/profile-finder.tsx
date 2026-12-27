import { useEffect, useRef, useState } from "react";
import { linkedInSearchUrl, type PersonMatch } from "@/lib/voice";

type Search = { searched: boolean; matches: PersonMatch[] };
// Searches are limited per day, so the same person is never looked up twice on one visit.
const searches = new Map<string, Promise<Search>>();
function findPerson(name: string, company: string): Promise<Search> {
  const key = JSON.stringify([name.toLowerCase(), company.toLowerCase()]);
  let search = searches.get(key);
  if (!search) {
    search = fetch("/api/people", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ name, company }),
    }).then((response) => {
      if (!response.ok) throw new Error("Search failed.");
      return response.json() as Promise<Search>;
    });
    search.catch(() => searches.delete(key));
    searches.set(key, search);
  }
  return search;
}

/** Long enough after the last keystroke that a half-typed name isn't searched. */
const PAUSE = 1200;
const fullName = (name: string) => name.trim().split(/\s+/).filter(Boolean).length > 1;

/**
 * Finds the LinkedIn profile of a named person from their name and company. One clear
 * match is filled in; otherwise the candidate picks, or uses LinkedIn's own search.
 */
export default function ProfileFinder({
  name,
  company,
  as,
  url,
  onChange,
  startNow = false,
}: {
  name: string;
  company: string;
  /** Their part, such as "HR contact". */
  as: string;
  url: string;
  /** Called after a search too, so it must not close over old form state. */
  onChange: (url: string) => void;
  /** Search as soon as it appears, not only once the name is typed or changed. */
  startNow?: boolean;
}) {
  const who = name.trim();
  const where = company.trim();
  const [result, setResult] = useState<Search | null>(null);
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const seen = useRef(startNow ? "" : who + "|" + where);
  const filled = useRef("");
  const latest = useRef({ url, onChange });
  latest.current = { url, onChange };
  const turn = useRef(0);

  async function search() {
    const mine = ++turn.current;
    setBusy(true);
    let found: Search = { searched: false, matches: [] };
    try {
      found = await findPerson(who, where);
    } catch {
      // The LinkedIn button below still works.
    }
    if (mine !== turn.current) return;
    setBusy(false);
    setResult(found);
    const sure = found.matches.filter((m) => m.sure);
    if (sure.length === 1 && !latest.current.url) {
      filled.current = sure[0].url;
      latest.current.onChange(sure[0].url);
    }
  }
  useEffect(
    () => () => {
      turn.current++;
    },
    [],
  );
  useEffect(() => {
    const now = who + "|" + where;
    if (seen.current === now) return;
    seen.current = now;
    turn.current++;
    setBusy(false);
    setResult(null);
    setChoosing(false);
    // A profile filled in for the previous name isn't this person's.
    if (filled.current && filled.current === latest.current.url) latest.current.onChange("");
    else if (latest.current.url) return;
    filled.current = "";
    if (!fullName(who) || !where) return;
    const timer = setTimeout(() => void search(), startNow ? 0 : PAUSE);
    return () => clearTimeout(timer);
  }, [who, where]);

  if (who.length < 2) return null;
  const matches = result?.matches || [];
  const picked = matches.find((m) => m.url === url);
  if (url && !choosing)
    return (
      <div className="finder">
        <p>
          <b>{picked?.name || who}</b> on LinkedIn
          {picked?.headline && <small>{picked.headline}</small>}
        </p>
        {filled.current === url && <p>We filled this in. Check it&apos;s the right person.</p>}
        <div className="finder-links">
          <a className="subtle-link" href={url} target="_blank" rel="noreferrer">
            View profile
          </a>
          <button type="button" className="subtle-link" onClick={() => setChoosing(true)}>
            Change
          </button>
        </div>
      </div>
    );
  return (
    <div className="finder" role="group" aria-label={`LinkedIn profile of ${who}`}>
      <p>
        <b>
          Which {who} is your {as}?
        </b>
      </p>
      {busy && <p role="status">Searching for their LinkedIn profile…</p>}
      {matches.map((m) => (
        <div className="finder-match" key={m.url}>
          <button
            type="button"
            className="button secondary"
            aria-pressed={m.url === url}
            onClick={() => {
              filled.current = "";
              onChange(m.url);
              setChoosing(false);
            }}
          >
            <b>{m.name}</b>
            {m.headline && <small>{m.headline}</small>}
          </button>
          <a className="subtle-link" href={m.url} target="_blank" rel="noreferrer">
            View
          </a>
        </div>
      ))}
      {result?.searched && !matches.length && <p>No profile found for this name.</p>}
      {!busy && (
        <div className="finder-manual">
          {!result && where && (
            <button type="button" className="button secondary" onClick={() => void search()}>
              Find their profile
            </button>
          )}
          <a
            className="button secondary"
            href={linkedInSearchUrl(who, where)}
            target="_blank"
            rel="noreferrer"
          >
            Search on LinkedIn ↗
          </a>
          <label>
            {matches.length ? "Or paste their profile link" : "Paste their profile link"}
            <input
              className="input"
              type="url"
              placeholder="https://www.linkedin.com/in/…"
              value={picked ? "" : url}
              onChange={(e) => {
                filled.current = "";
                setChoosing(true);
                onChange(e.target.value.trim());
              }}
            />
          </label>
        </div>
      )}
      {url && (
        <div className="finder-links">
          <button type="button" className="subtle-link" onClick={() => setChoosing(false)}>
            Done
          </button>
          <button
            type="button"
            className="subtle-link"
            onClick={() => {
              filled.current = "";
              onChange("");
            }}
          >
            Remove this profile
          </button>
        </div>
      )}
    </div>
  );
}
