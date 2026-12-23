/* Phase 1 landing: guests browse first; OTP is a modal, not the opening screen.
   Uses only verified endpoints: GET /api/jobs/public (added in this PR,
   safe fields, no phone numbers), POST /api/otp/send, POST /api/otp/verify.
   Signed-in flow in index.html is untouched. */
(() => {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  // Resume intent after login reload (e.g. employer chose "Post a job").
  if (localStorage.getItem("wc_token")) {
    const intent = sessionStorage.getItem("pt_intent");
    if (intent) {
      sessionStorage.removeItem("pt_intent");
      const label = intent === "post" ? "Post work" : "Find work";
      const t = setInterval(() => {
        const b = [...document.querySelectorAll(".tabs button")].find(x => x.textContent.trim() === label);
        if (b) { b.click(); clearInterval(t); }
      }, 200);
      setTimeout(() => clearInterval(t), 5000);
    }
    return;
  }
  const app = document.querySelector("#app");
  if (!app) return;
  app.hidden = true;
  document.body.classList.add("landing-on");
  const FALLBACK_CATS = ["Delivery","Cleaning","Cooking / Kitchen","Shop helper","Tutoring","Farm work","Construction"];
  let jobs = [], cat = "";
  const el = document.createElement("main");
  el.className = "landing";
  el.innerHTML = `
  <section class="hero">
    <p class="eyebrow">Part-time work, near you</p>
    <h2>Find local part-time jobs.<br>Hire help for a few hours.</h2>
    <p class="sub">Browse open jobs in your area first — log in with a phone OTP only when you want to apply or post work.</p>
    <form class="searchbar" id="pt-search" role="search">
      <label class="sr" for="pt-q">Job keyword</label>
      <input id="pt-q" type="search" placeholder="Job title or keyword" autocomplete="off">
      <label class="sr" for="pt-loc">Location</label>
      <input id="pt-loc" type="search" placeholder="Location / area" autocomplete="off">
      <button class="p" type="submit">Search jobs</button>
    </form>
    <div class="chips" id="pt-chips" aria-label="Job categories"></div>
    <div class="cta-row">
      <button class="p big" data-login="find">I want work</button>
      <button class="big" data-login="post">I want to hire</button>
    </div>
  </section>
  <section class="section" id="pt-jobs-section">
    <div class="section-head"><h3>Featured jobs</h3><span class="muted" id="pt-count"></span></div>
    <p class="muted">Latest open jobs. No account needed to look.</p>
    <div class="jobgrid" id="pt-jobs"><p class="muted">Loading jobs…</p></div>
  </section>
  <section class="section">
    <h3>How it works</h3>
    <div class="steps">
      <article><b>1. Search</b><p>Find jobs by keyword, category and location.</p></article>
      <article><b>2. Log in with OTP</b><p>Enter your mobile number and the one-time code. No password.</p></article>
      <article><b>3. Apply or post</b><p>Workers apply in one tap. Employers post a job and see applicants.</p></article>
    </div>
  </section>
  <section class="section split">
    <article class="card"><h3>For workers</h3><p>Daily and hourly part-time work near home — delivery, shops, kitchens, tutoring and more.</p><button class="p" data-login="find">Find work</button></article>
    <article class="card"><h3>For employers</h3><p>Post a job in minutes and see who applied, with their area and phone number.</p><button class="p" data-login="post">Post a job</button></article>
  </section>
  <footer class="landing-foot">Part-Timers — local part-time work.</footer>
  <dialog id="pt-login" aria-labelledby="pt-login-title">
    <button class="dialog-x" id="pt-close" aria-label="Close login">×</button>
    <h3 id="pt-login-title">Log in with your phone</h3>
    <div id="pt-login-body"></div>
  </dialog>`;
  app.before(el);
  const who = document.querySelector("#who");
  if (who) who.innerHTML = `<button data-login="find">Log in</button><button class="p" data-login="post">Post a job</button>`;
  const $ = s => el.querySelector(s);
  function renderChips() {
    const cats = [...new Set(jobs.map(j => j.cat).filter(Boolean))];
    const list = cats.length ? cats : FALLBACK_CATS;
    $("#pt-chips").innerHTML = list.map(c => `<button type="button" class="chip${c === cat ? " on" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`).join("");
    el.querySelectorAll("[data-cat]").forEach(b => b.onclick = () => { cat = cat === b.dataset.cat ? "" : b.dataset.cat; renderChips(); renderJobs(); });
  }
  function renderJobs() {
    const q = $("#pt-q").value.trim().toLowerCase();
    const loc = $("#pt-loc").value.trim().toLowerCase();
    const list = jobs.filter(j =>
      (!cat || j.cat === cat) &&
      (!loc || String(j.place || "").toLowerCase().includes(loc)) &&
      (!q || `${j.title} ${j.cat} ${j.desc || ""}`.toLowerCase().includes(q)));
    $("#pt-count").textContent = list.length ? `${list.length} open job${list.length > 1 ? "s" : ""}` : "";
    $("#pt-jobs").innerHTML = list.length ? list.map(j => `
      <article class="card job">
        <div class="row" style="justify-content:space-between"><h4>${esc(j.title)}</h4><span class="pay">${esc(j.pay)}</span></div>
        <span class="tag">${esc(j.cat)}</span>
        <p class="muted">📍 ${esc(j.place)} &nbsp; 🗓 ${esc(j.when)}</p>
        <p>${esc(j.desc || "")}</p>
        <button class="p" data-login="find">Apply — log in</button>
      </article>`).join("")
      : `<div class="empty card">No open jobs match yet. Try another location or category — or post the first job.<br><br><button class="p" data-login="post">Post a job</button></div>`;
    wireLogin();
  }
  $("#pt-search").onsubmit = e => { e.preventDefault(); renderJobs(); $("#pt-jobs-section").scrollIntoView({ behavior: "smooth" }); };
  ["#pt-q", "#pt-loc"].forEach(s => $(s).addEventListener("input", renderJobs));
  // OTP modal (same endpoints/payloads as index.html login)
  const dlg = $("#pt-login"), body = $("#pt-login-body");
  let phone = "", devOtp = "";
  function loginStep(step, msg = "") {
    body.innerHTML = step === "phone" ? `
      <label>Mobile number</label><input id="pt-ph" inputmode="tel" autocomplete="tel" placeholder="9876543210">
      <button class="p w" id="pt-go">Send OTP</button><p class="err">${esc(msg)}</p>` : `
      <label>Enter the OTP sent to ${esc(phone)}</label>
      <input id="pt-otp" inputmode="numeric" autocomplete="one-time-code" maxlength="8">
      ${devOtp ? `<div class="note">DEV mode (no SMS): your OTP is <b>${esc(devOtp)}</b></div>` : ""}
      <button class="p w" id="pt-go">Verify &amp; continue</button>
      <button class="w" id="pt-back">Change number</button><p class="err">${esc(msg)}</p>`;
    body.querySelector("input").focus();
    if (step === "otp") $("#pt-back").onclick = () => loginStep("phone");
    $("#pt-go").onclick = async () => {
      const btn = $("#pt-go"); btn.disabled = true;
      try {
        if (step === "phone") {
          const r = await post("/api/otp/send", { phone: $("#pt-ph").value });
          phone = r.phone; devOtp = r.devOtp || ""; loginStep("otp");
        } else {
          const r = await post("/api/otp/verify", { phone, code: $("#pt-otp").value });
          localStorage.setItem("wc_token", r.token);
          location.reload(); // existing profile/main flow takes over
        }
      } catch (e) { loginStep(step, e.message); }
    };
  }
  async function post(url, data) {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Something went wrong");
    return j;
  }
  function openLogin(intent) {
    sessionStorage.setItem("pt_intent", intent || "find");
    loginStep("phone");
    if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
  }
  function wireLogin() {
    document.querySelectorAll("[data-login]").forEach(b => b.onclick = () => openLogin(b.dataset.login));
  }
  $("#pt-close").onclick = () => dlg.close();
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
  wireLogin(); renderChips();
  fetch("/api/jobs/public")
    .then(r => r.ok ? r.json() : Promise.reject(new Error("jobs unavailable")))
    .then(list => { jobs = Array.isArray(list) ? list : []; renderChips(); renderJobs(); })
    .catch(() => { jobs = []; renderJobs(); });
})();
