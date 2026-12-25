const express = require("express");
const jwt = require("jsonwebtoken");
const Database = require("better-sqlite3");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { hashOtp } = require("./otp");
try { process.loadEnvFile?.(".env"); } catch {}

const PORT = process.env.PORT || 3000;
const SECRET = process.env.JWT_SECRET || "dev-secret-change-me";
const CC = process.env.DEFAULT_COUNTRY_CODE || "+91";
const { sendWhatsAppOtp, isWhatsAppConfigured } = require("./whatsapp");
if (!isWhatsAppConfigured()) console.warn("WARNING: WhatsApp OTP is not configured (set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID). " + (process.env.NODE_ENV === "production" ? "OTP requests will fail in production." : "OTPs will be printed here in development only."));

if (process.env.NODE_ENV === "production" && SECRET === "dev-secret-change-me") { console.error("Set JWT_SECRET"); process.exit(1); }

const dbFile = process.env.DB_FILE || "part-timers.db";
if (dbFile !== ":memory:") fs.mkdirSync(path.dirname(path.resolve(dbFile)), { recursive: true });
const db = new Database(dbFile);
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS users(phone TEXT PRIMARY KEY, name TEXT, area TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, title TEXT, cat TEXT, pay TEXT, whenText TEXT, place TEXT, descr TEXT, status TEXT DEFAULT 'open', created INTEGER);
CREATE TABLE IF NOT EXISTS applications(job_id INTEGER, phone TEXT, created INTEGER, PRIMARY KEY(job_id, phone));
`);

const app = express();
app.use(express.json({ limit: "20kb" }));
const webDist = path.join(__dirname, "../../apps/web/dist"); if (fs.existsSync(webDist)) app.use(express.static(webDist)); app.use(express.static(path.join(__dirname, "../../apps/web")));

// ---- tiny rate limiter (per key, per window) ----
const hits = new Map();
const limit = (key, max, ms) => {
  const now = Date.now(), arr = (hits.get(key) || []).filter(t => now - t < ms);
  if (arr.length >= max) return false;
  arr.push(now); hits.set(key, arr); return true;
};
setInterval(() => hits.clear(), 3600e3).unref();

const normPhone = p => {
  let s = String(p || "").replace(/[^\d+]/g, "");
  if (/^\d{10}$/.test(s)) s = CC + s;
  else if (/^\d{11,15}$/.test(s)) s = "+" + s;
  return /^\+\d{11,15}$/.test(s) ? s : null;
};
const clean = (v, n) => String(v ?? "").trim().slice(0, n);

// ---- OTP: WhatsApp Cloud API, console code in development only ----
const otpCodes = new Map(); const OTP_TTL_MS = 300e3, OTP_MAX_TRIES = 5, OTP_RESEND_MS = 30e3;

app.post("/api/otp/send", async (req, res) => {
  const phone = normPhone(req.body.phone);
  if (!phone) return res.status(400).json({ error: "Enter a valid phone number" });
  const prevOtp = otpCodes.get(phone); if (prevOtp && Date.now() - prevOtp.lastSent < OTP_RESEND_MS) return res.status(429).json({ error: "Please wait a few seconds before requesting a new OTP." }); if (!limit("ip:" + req.ip, 20, 3600e3) || !limit("ph:" + phone, 3, 600e3))
    return res.status(429).json({ error: "Too many requests. Try again in a few minutes." });
  const code = String(crypto.randomInt(100000, 1000000)); otpCodes.set(phone, { hash: hashOtp(SECRET, phone, code), exp: Date.now() + OTP_TTL_MS, tries: 0, lastSent: Date.now() }); if (!isWhatsAppConfigured()) { if (process.env.NODE_ENV === "production") { otpCodes.delete(phone); console.error("WhatsApp OTP is not configured; refusing to send OTP in production."); return res.status(503).json({ error: "OTP service is not configured. Please try again later." }); } console.warn("WARNING: WhatsApp not configured; development OTP fallback for " + phone);
    console.log(`[DEV OTP] ${phone}: ${code}`);
    return res.json({ ok: true, phone, devOtp: code });
  }
  try { await sendWhatsAppOtp(phone, code); } catch (e) {
  otpCodes.delete(phone); console.error("WhatsApp OTP send error:", e.message); return res.status(502).json({ error: "Could not send OTP on WhatsApp. Check the number and try again." }); }
  res.json({ ok: true, phone });
});

app.post("/api/otp/verify", async (req, res) => {
  const phone = normPhone(req.body.phone), code = clean(req.body.code, 8);
  if (!phone || !code) return res.status(400).json({ error: "Phone and code required" });
  if (!limit("v:" + phone, 8, 600e3)) return res.status(429).json({ error: "Too many attempts. Request a new OTP later." });
  let good = false;
  {
    const d = otpCodes.get(phone);
    good = !!d && d.exp > Date.now() && ++d.tries <= OTP_MAX_TRIES && crypto.timingSafeEqual(hashOtp(SECRET, phone, code), d.hash);
    if (good || (d && d.tries >= OTP_MAX_TRIES)) otpCodes.delete(phone);
    }

  if (!good) return res.status(401).json({ error: "Wrong or expired OTP" });
  db.prepare("INSERT OR IGNORE INTO users(phone, created) VALUES(?, ?)").run(phone, Date.now());
  const token = jwt.sign({ phone }, SECRET, { expiresIn: "30d" }); res.json({ ok: true, token, user: db.prepare("SELECT phone, name, area FROM users WHERE phone = ?").get(phone) });
});

// ---- auth middleware ----
function auth(req, res, next) {
  try {
    const t = (req.headers.authorization || "").replace("Bearer ", "");
    req.phone = jwt.verify(t, SECRET).phone;
    if (!db.prepare("SELECT 1 FROM users WHERE phone=?").get(req.phone)) throw 0;
    next();
  } catch { res.status(401).json({ error: "Please log in again" }); }
}
const api = express.Router();
api.use(auth);

api.get("/me", (req, res) => res.json(db.prepare("SELECT phone,name,area FROM users WHERE phone=?").get(req.phone)));
api.put("/me", (req, res) => {
  const name = clean(req.body.name, 60), area = clean(req.body.area, 80);
  if (!name) return res.status(400).json({ error: "Name required" });
  db.prepare("UPDATE users SET name=?, area=? WHERE phone=?").run(name, area, req.phone);
  res.json({ phone: req.phone, name, area });
});

const JOB_SQL = `SELECT j.id, j.title, j.cat, j.pay, j.whenText AS "when", j.place, j.descr AS "desc", j.status, j.created,
  u.name AS byName, (j.owner = @me) AS mine,
  EXISTS(SELECT 1 FROM applications a WHERE a.job_id=j.id AND a.phone=@me) AS applied,
  (SELECT COUNT(*) FROM applications a WHERE a.job_id=j.id) AS applicants
  FROM jobs j JOIN users u ON u.phone=j.owner`;

api.get("/jobs", (req, res) =>
  res.json(db.prepare(JOB_SQL + " WHERE j.status='open' OR j.owner=@me ORDER BY j.created DESC LIMIT 200").all({ me: req.phone })));

api.post("/jobs", (req, res) => {
  const b = req.body, j = { title: clean(b.title, 100), cat: clean(b.cat, 40), pay: clean(b.pay, 40), when: clean(b.when, 60), place: clean(b.place, 80), desc: clean(b.desc, 1000) };
  if (!j.title || !j.pay || !j.place) return res.status(400).json({ error: "Title, pay and place are required" });
  if (!limit("post:" + req.phone, 10, 3600e3)) return res.status(429).json({ error: "Posting too fast" });
  const r = db.prepare("INSERT INTO jobs(owner,title,cat,pay,whenText,place,descr,created) VALUES(?,?,?,?,?,?,?,?)")
    .run(req.phone, j.title, j.cat, j.pay, j.when, j.place, j.desc, Date.now());
  res.json({ id: r.lastInsertRowid });
});

const ownJob = (req, res) => {
  const j = db.prepare("SELECT * FROM jobs WHERE id=?").get(req.params.id);
  if (!j) { res.status(404).json({ error: "Not found" }); return null; }
  if (j.owner !== req.phone) { res.status(403).json({ error: "Not your job" }); return null; }
  return j;
};
api.patch("/jobs/:id", (req, res) => {
  if (!ownJob(req, res)) return;
  const st = req.body.status === "filled" ? "filled" : "open";
  db.prepare("UPDATE jobs SET status=? WHERE id=?").run(st, req.params.id);
  res.json({ ok: true });
});
api.delete("/jobs/:id", (req, res) => {
  if (!ownJob(req, res)) return;
  db.prepare("DELETE FROM applications WHERE job_id=?").run(req.params.id);
  db.prepare("DELETE FROM jobs WHERE id=?").run(req.params.id);
  res.json({ ok: true });
});

api.post("/jobs/:id/apply", (req, res) => {
  const j = db.prepare("SELECT * FROM jobs WHERE id=? AND status='open'").get(req.params.id);
  if (!j) return res.status(404).json({ error: "Job not available" });
  if (j.owner === req.phone) return res.status(400).json({ error: "You cannot apply to your own job" });
  db.prepare("INSERT OR IGNORE INTO applications VALUES(?,?,?)").run(j.id, req.phone, Date.now());
  res.json({ ok: true });
});
api.delete("/jobs/:id/apply", (req, res) => {
  db.prepare("DELETE FROM applications WHERE job_id=? AND phone=?").run(req.params.id, req.phone);
  res.json({ ok: true });
});

// Owner sees applicants (with phones). Worker sees poster phone only for jobs they applied to.
api.get("/mine", (req, res) => {
  const jobs = db.prepare(JOB_SQL + " WHERE j.owner=@me ORDER BY j.created DESC").all({ me: req.phone });
  const q = db.prepare("SELECT u.name, u.area, u.phone FROM applications a JOIN users u ON u.phone=a.phone WHERE a.job_id=? ORDER BY a.created");
  res.json(jobs.map(j => ({ ...j, people: q.all(j.id) })));
});
api.get("/applied", (req, res) =>
  res.json(db.prepare(JOB_SQL.replace("u.name AS byName,", "u.name AS byName, j.owner AS byPhone,") +
    " WHERE EXISTS(SELECT 1 FROM applications a WHERE a.job_id=j.id AND a.phone=@me) ORDER BY j.created DESC").all({ me: req.phone })));

app.get("/api/jobs/public",(req,res)=>res.json(db.prepare(`SELECT id,title,cat,pay,whenText AS "when",place,descr AS "desc",status,created FROM jobs WHERE status='open' ORDER BY created DESC LIMIT 24`).all()));app.use("/api",api);
app.use("/api", api);
if(!process.env.VERCEL) app.listen(PORT, () => console.log(`Part-Timers running on http://localhost:${PORT}`));
app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));
module.exports = app;



