import { useEffect, useRef, useState } from "react";
import { Mic, Square, Upload } from "lucide-react";
import type { Interview } from "@/lib/types";
import {
  MAX_SECONDS,
  MAX_TRANSCRIPT,
  linkPerson,
  linkedInSearchUrl,
  missing,
  namedPeople,
  type NamedPerson,
  type PersonMatch,
  type VoiceDetails,
} from "@/lib/voice";
import { RATE, encodeWav, splitPoints } from "@/lib/wav";
import { dateAt } from "./data";

async function post<T>(path: string, body: string, type = "application/json"): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": type },
    cache: "no-store",
    body,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      (data as { error?: string }).error || "Something went wrong. Please try again.",
    );
  return data as T;
}

const base64 = (buffer: ArrayBuffer) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(new Error("This recording can't be read."));
    reader.readAsDataURL(new Blob([buffer]));
  });

async function speechToText(blob: Blob): Promise<string> {
  let samples: Float32Array;
  try {
    // Decoding in a 16 kHz context also converts the recording to 16 kHz.
    const decoded = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(
      await blob.arrayBuffer(),
    );
    samples = decoded.getChannelData(0);
  } catch {
    throw new Error("Your browser can't read this recording. Record here, or type instead.");
  }
  if (samples.length < RATE) throw new Error("That was too short. Tell us a little more.");
  if (samples.length > (MAX_SECONDS + 5) * RATE)
    throw new Error("Voice notes can be up to 5 minutes long.");
  const parts = await Promise.all(
    splitPoints(samples).map(async ([from, to]) =>
      post<{ text: string }>(
        "/api/voice/transcribe",
        await base64(encodeWav(samples.subarray(from, to))),
        "audio/wav",
      ),
    ),
  );
  const text = parts
    .map((p) => p.text)
    .filter(Boolean)
    .join(" ")
    .trim();
  if (text.length < 15) throw new Error("We couldn't hear enough. Try again closer to the mic.");
  return text.slice(0, MAX_TRANSCRIPT);
}

const clock = (seconds: number) =>
  Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");

/** Speak, upload or type an account of an interview. Hands back the fields it filled. */
export default function VoiceNote({
  onFilled,
}: {
  onFilled: (details: VoiceDetails, transcript: string) => void;
}) {
  const [phase, setPhase] = useState<"idle" | "starting" | "recording" | "listening" | "filling">(
    "idle",
  );
  const [seconds, setSeconds] = useState(0);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState("");
  const [unsent, setUnsent] = useState<Blob | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const open = useRef(true);
  const file = useRef<HTMLInputElement>(null);
  const release = () => stream.current?.getTracks().forEach((track) => track.stop());

  useEffect(() => {
    open.current = true;
    return () => {
      // Closing the dialog throws the recording away and turns the microphone off.
      open.current = false;
      if (recorder.current?.state === "recording") recorder.current.stop();
      release();
    };
  }, []);
  useEffect(() => {
    if (phase !== "recording") return;
    const began = Date.now();
    const timer = setInterval(() => {
      const passed = Math.floor((Date.now() - began) / 1000);
      setSeconds(passed);
      if (passed >= MAX_SECONDS) stop();
    }, 250);
    return () => clearInterval(timer);
  }, [phase]);

  function fail(e: unknown) {
    if (!open.current) return;
    setError((e as Error).message);
    setPhase("idle");
  }
  async function fill(account: string) {
    setError("");
    setPhase("filling");
    try {
      const { details } = await post<{ details: VoiceDetails }>(
        "/api/voice/extract",
        JSON.stringify({ text: account, today: dateAt() }),
      );
      if (open.current) onFilled(details, account);
    } catch (e) {
      // Keep the words, so nothing has to be said twice.
      setTyping(true);
      fail(e);
    }
  }
  async function listen(blob: Blob) {
    setError("");
    setUnsent(blob);
    setPhase("listening");
    try {
      const heard = await speechToText(blob);
      if (!open.current) return;
      setUnsent(null);
      setText(heard);
      await fill(heard);
    } catch (e) {
      fail(e);
    }
  }
  async function start() {
    setError("");
    setUnsent(null);
    setSeconds(0);
    setPhase("starting");
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = mic;
      if (!open.current) return release();
      const rec = new MediaRecorder(mic);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        release();
        if (open.current) void listen(new Blob(chunks, { type: rec.mimeType }));
      };
      recorder.current = rec;
      rec.start();
      setPhase("recording");
    } catch {
      release();
      fail(
        new Error(
          "We couldn't use your microphone. Allow it for this site in your browser, or type instead.",
        ),
      );
    }
  }
  function stop() {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }

  const busy = phase === "listening" || phase === "filling";
  return (
    <div className="voice-note">
      <p>
        Say it the way you&apos;d tell a friend, in English, Hindi or a mix. Loopback fills in the
        form and you check it before saving.
      </p>
      <ul className="voice-prompts">
        <li>Which company and role, and when it happened</li>
        <li>Who the HR contact and interviewers were, by name</li>
        <li>What they asked, how they behaved and how long it took</li>
        <li>What feedback you got and when they said they&apos;d reply</li>
      </ul>
      {busy ? (
        <p className="voice-status" role="status">
          {phase === "listening" ? "Listening to your recording…" : "Filling in the details…"}
        </p>
      ) : phase === "recording" ? (
        <button type="button" className="voice-button recording" onClick={stop}>
          <Square size={20} /> Stop and fill in · {clock(seconds)}
        </button>
      ) : (
        <>
          <button
            type="button"
            className="voice-button"
            disabled={phase === "starting"}
            onClick={start}
          >
            <Mic size={20} /> {phase === "starting" ? "Allow the microphone…" : "Start speaking"}
          </button>
          <div className="voice-others">
            <button type="button" className="button ghost" onClick={() => file.current?.click()}>
              <Upload size={16} /> Use a saved voice note
            </button>
            {!typing && (
              <button type="button" className="button ghost" onClick={() => setTyping(true)}>
                Type instead
              </button>
            )}
          </div>
        </>
      )}
      <input
        ref={file}
        hidden
        type="file"
        accept="audio/*,.opus,.m4a"
        onChange={(e) => {
          const chosen = e.target.files?.[0];
          e.target.value = "";
          if (!chosen) return;
          if (chosen.size > 30 * 1024 * 1024) setError("Choose a voice note under 5 minutes.");
          else void listen(chosen);
        }}
      />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {error && unsent && !busy && (
        <button type="button" className="button secondary" onClick={() => listen(unsent)}>
          Try this recording again
        </button>
      )}
      {typing && !busy && phase !== "recording" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void fill(text.trim());
          }}
        >
          <label className="form-field">
            <span className="field-label">What happened?</span>
            <textarea
              className="textarea"
              required
              minLength={15}
              maxLength={MAX_TRANSCRIPT}
              rows={6}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <button className="button primary">Fill in my interview</button>
        </form>
      )}
      <p className="voice-privacy">
        Cloudflare&apos;s AI turns your recording into text, then the recording is discarded. Names
        you mention may be looked up in a web search to suggest their LinkedIn profiles. Your entry
        stays private.
      </p>
    </div>
  );
}

type Search = { searched: boolean; matches: PersonMatch[] };
// Searches are limited per day, so changing "Save to" must not repeat one.
const searches = new Map<string, Promise<Search>>();
function findPerson(name: string, company: string): Promise<Search> {
  const key = JSON.stringify([name, company]);
  let search = searches.get(key);
  if (!search) {
    search = post<Search>("/api/people", JSON.stringify({ name, company }));
    search.catch(() => searches.delete(key));
    searches.set(key, search);
  }
  return search;
}

function Person({
  person,
  picked,
  onPick,
}: {
  person: NamedPerson;
  picked: string;
  onPick: (url: string) => void;
}) {
  const [found, setFound] = useState<PersonMatch[] | null>(null);
  const [searched, setSearched] = useState(false);
  useEffect(() => {
    let live = true;
    findPerson(person.name, person.company)
      .then((r) => {
        if (!live) return;
        setSearched(r.searched);
        setFound(r.matches);
      })
      .catch(() => live && setFound([]));
    return () => {
      live = false;
    };
  }, [person.name, person.company]);
  const other = !!picked && !found?.some((m) => m.url === picked);
  return (
    <fieldset className="voice-person">
      <legend>
        Which {person.name} is your {person.as}?
      </legend>
      {!found && <p role="status">Searching LinkedIn profiles…</p>}
      {found?.map((m) => (
        <div className="voice-match" key={m.url}>
          <label>
            <input
              type="radio"
              name={"person-" + person.key}
              checked={picked === m.url}
              onChange={() => onPick(m.url)}
            />
            <span>
              <b>{m.name}</b>
              {m.headline && <small>{m.headline}</small>}
            </span>
          </label>
          <a className="subtle-link" href={m.url} target="_blank" rel="noreferrer">
            View
          </a>
        </div>
      ))}
      {!!found?.length && (
        <div className="voice-match">
          <label>
            <input
              type="radio"
              name={"person-" + person.key}
              checked={!picked}
              onChange={() => onPick("")}
            />
            <span>None of these, or not sure</span>
          </label>
        </div>
      )}
      {found && !found.length && searched && <p>No profile found for this name.</p>}
      {found && (
        <div className="voice-manual">
          <a
            className="button secondary"
            href={linkedInSearchUrl(person.name, person.company)}
            target="_blank"
            rel="noreferrer"
          >
            Find on LinkedIn ↗
          </a>
          <label>
            Paste their profile link
            <input
              className="input"
              type="url"
              placeholder="https://www.linkedin.com/in/…"
              value={other ? picked : ""}
              onChange={(e) => onPick(e.target.value.trim())}
            />
          </label>
        </div>
      )}
    </fieldset>
  );
}

/** Shown above the filled form: what was heard, where it goes, and who the people are. */
export function VoiceFilled({
  entry,
  details,
  transcript,
  options,
  target,
  onTarget,
  onChange,
  onRedo,
}: {
  entry: Interview;
  details: VoiceDetails;
  transcript: string;
  options: Interview[];
  target: string;
  onTarget: (id: string) => void;
  onChange: (next: Interview) => void;
  onRedo: () => void;
}) {
  // Fixed when the note is applied, so editing a name below doesn't restart the search.
  const [people] = useState(() => namedPeople(entry, details));
  const gaps = missing(entry);
  const urlOf = (key: string) => {
    if (key === "hr") return entry.linkedinUrl;
    const [round, member] = key.split(".").map(Number);
    return entry.rounds?.[round]?.people[member]?.linkedinUrl || "";
  };
  return (
    <section className="voice-filled" aria-label="From your voice note">
      <h3>Filled in from what you said</h3>
      <p>
        Check the form below, then save.
        {gaps.length > 0 && " Not mentioned: " + gaps.join(", ") + "."}
      </p>
      {options.length > 0 && (
        <label>
          Save to
          <select className="input" value={target} onChange={(e) => onTarget(e.target.value)}>
            <option value="">A new application</option>
            {options.map((p) => (
              <option key={p.id} value={p.id}>
                {p.company} · {p.role} ({p.stage})
              </option>
            ))}
          </select>
        </label>
      )}
      {people.map((person) => (
        <Person
          key={person.key}
          person={person}
          picked={urlOf(person.key)}
          onPick={(url) => onChange(linkPerson(entry, person.key, url))}
        />
      ))}
      <details>
        <summary>What we heard</summary>
        <p>{transcript}</p>
        <button type="button" className="subtle-link" onClick={onRedo}>
          Record again
        </button>
      </details>
    </section>
  );
}
