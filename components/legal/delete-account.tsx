"use client";
import { useEffect, useState } from "react";

/** Lets a signed-in user permanently delete their account and everything linked to it. */
export default function DeleteAccount() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [typed, setTyped] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  useEffect(() => {
    fetch("/api/session")
      .then((r) => r.json() as Promise<{ signedIn?: boolean }>)
      .then((s) => setSignedIn(Boolean(s.signedIn)))
      .catch(() => setSignedIn(false));
  }, []);
  if (signedIn === null) return null;
  if (state === "done")
    return <p className="legal-note">Your account and all of its data have been deleted.</p>;
  if (!signedIn)
    return (
      <p className="legal-note">
        <a href="/signin?return_to=%2Fprivacy%23delete">Sign in</a> to delete your account here.
      </p>
    );
  async function remove() {
    setState("busy");
    try {
      const response = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: typed }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Deletion failed.");
      setState("done");
    } catch (error) {
      setMessage((error as Error).message);
      setState("error");
    }
  }
  return (
    <div className="legal-delete">
      <label>
        Type <b>DELETE</b> to permanently remove your account, journal, reviews and reports. This
        can&apos;t be undone.
        <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type DELETE" />
      </label>
      <button disabled={typed !== "DELETE" || state === "busy"} onClick={remove}>
        {state === "busy" ? "Deleting…" : "Delete my account"}
      </button>
      {state === "error" && <p className="legal-note">{message}</p>}
    </div>
  );
}
