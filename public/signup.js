// Sign-up prompt for signed-out visitors, loaded on every page (the app layout and the
// standalone /managers page). Shows a closable pop-up on a first visit and keeps a
// "Sign up" button on screen. Sign-up and sign-in are the same Google flow.
(() => {
  if (document.getElementById("lbSignup")) return;
  const KEY = "loopback.signup.dismissed";
  // After the pop-up is closed it comes back every 2 minutes, across pages and reloads.
  const REPEAT_MS = 2 * 60 * 1000;
  // Pages where a pop-up would get in the way of reading. The button still shows.
  const NO_POPUP = ["/privacy", "/terms"];

  const get = () => {
    try {
      return Number(localStorage.getItem(KEY)) || 0;
    } catch {
      return 0;
    }
  };
  const remember = () => {
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {}
  };
  const track = (detail) => window.dispatchEvent(new CustomEvent("loopback-action", { detail }));
  const returnTo = () =>
    "/signin?return_to=" +
    encodeURIComponent((location.pathname + location.search + location.hash).slice(0, 300));

  async function start() {
    let who;
    try {
      const response = await fetch("/api/session", { credentials: "same-origin" });
      if (!response.ok) return;
      who = await response.json();
    } catch {
      return;
    }
    if (!who || who.signedIn) return;

    const box = document.createElement("div");
    box.id = "lbSignup";
    box.innerHTML = `<style>
#lbSignup{font:16px/1.5 "Aptos","Segoe UI",Arial,sans-serif;color:#272435}
#lbSignup .lbs-pill{position:fixed;left:14px;bottom:12px;z-index:15;display:inline-flex;align-items:center;gap:6px;font:600 14px "Segoe UI",sans-serif;background:#176c60;color:white;border:none;border-radius:12px;padding:11px 16px;cursor:pointer;box-shadow:0 2px 10px #0d3b3333;text-decoration:none}
#lbSignup .lbs-pill:hover{background:#0f574d}
#lbSignup dialog{box-sizing:border-box;margin:auto;color:#272435;padding:26px 24px 22px;width:min(94%,440px);max-height:92dvh;overflow:auto;border:none;border-radius:20px;background:white}
#lbSignup dialog::backdrop{background:#231b4066}
#lbSignup .lbs-x{position:absolute;top:12px;right:12px;width:36px;height:36px;border-radius:10px;border:none;background:#f1eefb;color:#503994;font:20px/1 sans-serif;cursor:pointer}
#lbSignup .lbs-tag{font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#654abb;margin:0 0 8px}
#lbSignup h2{font:400 28px/1.15 Georgia,serif;letter-spacing:-.02em;margin:0 40px 12px 0;color:#272435}
#lbSignup ul{margin:0 0 18px;padding:0;list-style:none}
#lbSignup li{position:relative;padding-left:24px;margin:8px 0;font-size:15px;color:#3f3a52}
#lbSignup li::before{content:"✓";position:absolute;left:0;color:#176c60;font-weight:700}
#lbSignup .lbs-go{display:block;text-align:center;background:#634bb7;color:white;font:600 16px "Segoe UI",sans-serif;padding:13px;border-radius:12px;text-decoration:none}
#lbSignup .lbs-go:hover{background:#50399e}
#lbSignup .lbs-later{display:block;width:100%;margin-top:8px;background:none;border:none;color:#5942aa;font:600 15px "Segoe UI",sans-serif;padding:10px;cursor:pointer}
#lbSignup .lbs-small{font-size:13px;color:#6b6580;margin:12px 0 0;text-align:center}
#lbSignup .lbs-small a{color:#5942aa}
body{padding-bottom:60px}
@media print{#lbSignup{display:none}}
</style>
<a class="lbs-pill" href="/signin" target="_top">Sign up free</a>
<dialog aria-labelledby="lbsTitle">
<button type="button" class="lbs-x" aria-label="Close">×</button>
<p class="lbs-tag">Free for job seekers</p>
<h2 id="lbsTitle">Know who’s worth your time before you invest it.</h2>
<ul>
<li>Track every application and spot ghosting early</li>
<li>Get reminders to follow up when a recruiter goes quiet</li>
<li>Read community reviews of recruiters, interviewers and managers</li>
</ul>
<a class="lbs-go" href="/signin" target="_top">Sign up with Google</a>
<button type="button" class="lbs-later">Not now</button>
<p class="lbs-small">Already joined? The same button signs you in. Your tracker is private by default. <a href="/privacy">Privacy</a></p>
</dialog>`;
    document.body.appendChild(box);

    const dialog = box.querySelector("dialog");
    const pill = box.querySelector(".lbs-pill");
    const go = box.querySelector(".lbs-go");
    let shown = false;

    // Links are refreshed on click so sign-in returns to the page the visitor is on now.
    for (const link of [pill, go])
      link.addEventListener("click", () => {
        link.href = returnTo();
        remember();
        track("signup_clicked");
      });

    function open() {
      if (dialog.open) return;
      dialog.showModal();
      go.focus();
      if (!shown) track("signup_prompt_shown");
      shown = true;
    }
    let timer;
    function schedule(delay) {
      if (NO_POPUP.includes(location.pathname)) return;
      clearTimeout(timer);
      // Never cover another open dialog: try again shortly instead.
      timer = setTimeout(() => {
        if (document.querySelector("dialog[open]")) schedule(10000);
        else open();
      }, delay);
    }
    function dismiss() {
      remember();
      if (dialog.open) dialog.close();
      track("signup_dismissed");
      schedule(REPEAT_MS);
    }
    box.querySelector(".lbs-x").addEventListener("click", dismiss);
    box.querySelector(".lbs-later").addEventListener("click", dismiss);
    dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      dismiss();
    });
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) dismiss();
    });

    // Give the page a moment to render, or wait out the rest of the 2 minutes.
    schedule(Math.max(1200, Math.min(REPEAT_MS, REPEAT_MS - (Date.now() - get()))));
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else void start();
})();
