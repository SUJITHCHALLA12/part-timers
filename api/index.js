// Vercel serverless entry point: same-project /api for the Express app.
// SQLite can only write to /tmp on Vercel (ephemeral per instance).
process.env.DB_FILE = process.env.DB_FILE || "/tmp/part-timers.db";
module.exports = require("../services/api/server");
