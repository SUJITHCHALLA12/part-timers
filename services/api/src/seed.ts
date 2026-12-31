import { Pool } from "pg";
import { loadConfig } from "./config";

// Local development seed only. Fixed UUIDs and a clearly fake phone number
// keep it idempotent; never run against production.
const EMPLOYER_ID = "00000000-0000-4000-8000-000000000001";
const JOBS = [
  { id: "00000000-0000-4000-8000-000000000101", title: "Evening shop helper", category: "retail", pay: 40000, area: "Tadipatri", lng: 78.0130, lat: 14.9100, shiftStart: "17:00", shiftEnd: "21:00", payTiming: "daily" },
  { id: "00000000-0000-4000-8000-000000000102", title: "Cafe counter help", category: "food", pay: 50000, area: "Tadipatri", lng: 78.0300, lat: 14.9200, shiftStart: "09:00", shiftEnd: "13:00", payTiming: "weekly" },
  { id: "00000000-0000-4000-8000-000000000103", title: "Warehouse packing", category: "logistics", pay: 60000, area: "Anantapur", lng: 77.6000, lat: 14.6800, shiftStart: "08:00", shiftEnd: "16:00", payTiming: "end_of_shift" }
];

export async function runSeed(databaseUrl: string): Promise<void> {
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await pool.query(
      `INSERT INTO users (id, phone_e164, role, display_name, area)
       VALUES ($1, '+910000000000', 'employer', 'Demo employer', 'Tadipatri')
       ON CONFLICT (id) DO NOTHING`, [EMPLOYER_ID]);
    for (const job of JOBS) {
      await pool.query(
        `INSERT INTO jobs (id, employer_id, title, category, description, pay_amount_paise,
                           pay_period, area, location, shift_start_time, shift_end_time,
                           pay_timing, status)
         VALUES ($1, $2, $3, $4, 'Local seed job', $5, 'day', $6,
                 ST_SetSRID(ST_MakePoint($7, $8), 4326)::geography, $9, $10, $11, 'open')
         ON CONFLICT (id) DO NOTHING`,
        [job.id, EMPLOYER_ID, job.title, job.category, job.pay, job.area, job.lng, job.lat,
         job.shiftStart, job.shiftEnd, job.payTiming]);
    }
  } finally { await pool.end(); }
}

if (require.main === module) {
  const config = loadConfig();
  if (config.nodeEnv === "production") throw new Error("Seed is local development only");
  if (!config.databaseUrl) throw new Error("DATABASE_URL is required to seed");
  runSeed(config.databaseUrl)
    .then(() => console.log(JSON.stringify({ level: "info", msg: "seed complete" })))
    .catch((err: unknown) => { console.error(err); process.exit(1); });
}
