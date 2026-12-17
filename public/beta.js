(() => {
  if (document.getElementById("lbFeedback")) return;
  const get = (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const save = (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch {}
  };
  const key = "loopback.visitor",
    privacy = "loopback.optout";
  const browser = get(key) || crypto.randomUUID();
  const restricted = navigator.doNotTrack === "1" || navigator.globalPrivacyControl;
  let enabled = !restricted && !get(privacy);
  function area() {
    const h = location.hash.slice(1);
    return location.pathname === "/managers"
      ? h === "prep"
        ? "prep"
        : "managers"
      : ["journal", "analytics", "community", "review", "about", "founder"].includes(h)
        ? h
        : h.startsWith("recruiters/") // a recruiter's page; the name is never sent
          ? "community"
          : "home";
  }
  function send(data) {
    return fetch("/api/beta", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ browser, ...data }),
    });
  }
  function log(feature) {
    if (!enabled || area() === "founder" || feature === "founder") return;
    save(key, browser);
    send({ feature }).catch(() => {});
  }
  let last = "";
  function visit() {
    const next = area();
    if (next !== last) {
      last = next;
      log(next);
    }
  }
  visit();
  window.addEventListener("hashchange", visit);
  window.addEventListener("loopback-view", visit);
  window.addEventListener("loopback-action", (e) => log(e.detail));
  const container = document.createElement("div");
  container.id = "lbFeedback";
  container.innerHTML = `<style>
 #lbFeedback{font:16px/1.5 "Segoe UI",sans-serif;color:#272435}#lbFeedback button{font:600 14px "Segoe UI",sans-serif;background:#6046b0;color:white;cursor:pointer;border:none;padding:11px 16px;border-radius:12px}
 #lbFeedback .fbtrigger{position:fixed;right:14px;bottom:12px;z-index:15;box-shadow:0 2px 10px #24145422}
 #lbFeedback dialog{box-sizing:border-box;margin:auto;color:#272435;padding:24px;width:min(94%,460px);max-height:90vh;overflow:auto;border:none;border-radius:20px;background:white}
 #lbFeedback dialog::backdrop{background:#231b4066}#lbFeedback h2{font:28px Georgia;margin:0 0 14px}
 #lbFeedback p{font-size:14px;color:#534e66;margin:12px 0}#lbFeedback label{display:block;margin:10px 0}
 #lbFeedback select,#lbFeedback textarea{display:block;width:100%;box-sizing:border-box;background:white;color:#272435;border:1px solid #cdc8dc;border-radius:8px;padding:10px;font:16px "Segoe UI",sans-serif;margin:5px 0}
 #lbFeedback .closefb{float:right;background:#eeeafb;color:#503994}#lbFeedback input{accent-color:#6248bc}body{padding-bottom:60px}
 </style><button class="fbtrigger">Feedback</button><dialog aria-label="Feedback"><button class="closefb">Close</button><h2>Help improve Loopback</h2>
 <form><p>Sent privately to the project moderator. Please leave out names, contact details and interview notes.</p>
 <label>What would you like to share?<select name="kind"><option>Idea</option><option>Issue</option><option>Confusing</option><option>Helpful</option></select></label>
 <label>Your feedback<textarea name="message" rows="4" minlength="5" maxlength="1200" required placeholder="What were you trying to do? What happened?"></textarea></label>
 <button type="submit">Send feedback</button></form><p role="status"></p>
 <details><summary>Usage privacy</summary><p>We count feature use with a random browser ID and a hashed account ID when signed in. No search terms or journal text are sent as usage data. Feedback includes the current feature and a hashed identifier to limit spam.</p>
 <label><input type="checkbox"> Allow usage measurement on this browser</label></details></dialog>`;
  document.body.append(container);
  const $ = (s) => container.querySelector(s),
    dialog = $("dialog"),
    form = $("form"),
    status = $("[role=status]"),
    opt = $("input");
  opt.checked = enabled;
  opt.disabled = !!restricted;
  opt.onchange = () => {
    enabled = opt.checked;
    save(privacy, enabled ? "" : "1");
  };
  $(".fbtrigger").onclick = () => {
    status.textContent = "";
    dialog.showModal();
  };
  $(".closefb").onclick = () => dialog.close();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const b = $("form button");
    b.disabled = true;
    try {
      const r = await send({
        feature: area() === "founder" ? "about" : area(),
        kind: form.elements.kind.value,
        message: form.elements.message.value,
      });
      if (!r.ok) {
        status.textContent = (await r.json()).error;
        return;
      }
      form.reset();
      status.textContent = "Thank you. Your feedback has been sent.";
    } catch {
      status.textContent = "Could not send. Please try again.";
    } finally {
      b.disabled = false;
    }
  };
})();
