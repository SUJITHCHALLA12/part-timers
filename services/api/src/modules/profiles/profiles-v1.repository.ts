import type { DbPool } from "../../db";
import { ApiError } from "../../errors";
import type { CleanPhoto, PhotoKind } from "./photo";
import {
  selectCertificates, type CertificateBadge
} from "../certificates/certificates.repository";

export interface StoredPhoto extends CleanPhoto { updated_at: string }

export { WORK_CATEGORIES } from "../jobs/categories";
export const LANGUAGES = [
  "english", "hindi", "telugu", "tamil", "kannada", "malayalam",
  "marathi", "bengali", "gujarati", "punjabi", "odia", "urdu", "other"
] as const;
export const SLOTS = ["morning", "afternoon", "evening", "night"] as const;
export type Slot = (typeof SLOTS)[number];
export interface AvailabilitySlot { weekday: number; slot: Slot }

export interface QuickStartInput {
  display_name: string;
  intent: "work" | "hire" | "both";
  adult_confirmed: true;
  preferred_language: string;
  area: string;
}
export interface QuickStartState {
  display_name: string | null;
  intent: "work" | "hire" | "both";
  adult_confirmed: boolean;
  preferred_language: string | null;
  area: string | null;
  complete: boolean;
}

export interface WorkerProfileInput {
  display_name?: string;
  locality: string | null;
  pincode: string | null;
  travel_radius_km: number;
  categories: string[];
  languages: string[];
  skills: string[];
  experience_level: "new" | "some" | "experienced" | null;
  about: string | null;
  education: string | null;
  expected_daily_pay_paise: number | null;
  has_two_wheeler: boolean | null;
  has_smartphone: boolean | null;
  has_driving_licence: boolean | null;
}
/** Internal record: may carry private columns. Routes must serialise
 * through the allowlists in profiles-v1.routes.ts, never return as-is. */
export interface WorkerProfileRecord extends Omit<WorkerProfileInput, "display_name"> {
  user_id: string;
  display_name: string | null;
  availability: AvailabilitySlot[];
  phone_e164?: string;
  rating_avg?: number | null;
  rating_count?: number;
  photo_updated_at?: string | null;
  certificates?: CertificateBadge[];
}

export interface EmployerProfileInput {
  employer_type: "individual" | "household" | "business" | "event" | null;
  public_name: string | null;
  business_category: string | null;
  locality: string | null;
  contact_person_name: string | null;
  about: string | null;
  safety_declaration: boolean;
}
export interface EmployerProfileRecord extends Omit<EmployerProfileInput, "safety_declaration"> {
  user_id: string;
  safety_declaration_at: string | null;
  photo_updated_at?: string | null;
  phone_e164?: string;
  rating_avg?: number | null;
  rating_count?: number;
}

export interface ReportInput {
  reported_user_id?: string;
  job_id?: string;
  application_id?: string;
  reason: "safety" | "fraud" | "harassment" | "spam" | "wrong_details" | "other";
  details?: string;
}

export interface ProfilesV1Repository {
  getQuickStart(userId: string): Promise<QuickStartState | null>;
  putQuickStart(userId: string, input: QuickStartInput): Promise<QuickStartState>;
  getWorkerProfile(userId: string): Promise<WorkerProfileRecord | null>;
  putWorkerProfile(userId: string, input: WorkerProfileInput): Promise<WorkerProfileRecord>;
  putAvailability(userId: string, slots: AvailabilitySlot[]): Promise<AvailabilitySlot[]>;
  getEmployerProfile(userId: string): Promise<EmployerProfileRecord | null>;
  putEmployerProfile(userId: string, input: EmployerProfileInput): Promise<EmployerProfileRecord>;
  /** Employer-only view of an applicant. Throws 404/403 when not theirs. */
  getApplicationWorkerProfile(applicationId: string, employerId: string): Promise<WorkerProfileRecord>;
  getPublicEmployerProfile(employerId: string): Promise<EmployerProfileRecord | null>;
  createReport(reporterId: string, input: ReportInput): Promise<{ id: string; status: string }>;
  blockUser(blockerId: string, blockedId: string): Promise<void>;
  unblockUser(blockerId: string, blockedId: string): Promise<void>;
  listBlocks(blockerId: string): Promise<Array<{ user_id: string; first_name: string | null }>>;
  putPhoto(userId: string, kind: PhotoKind, photo: CleanPhoto): Promise<{ updated_at: string }>;
  deletePhoto(userId: string, kind: PhotoKind): Promise<boolean>;
  getPhoto(userId: string, kind: PhotoKind): Promise<StoredPhoto | null>;
  /** Self, or an employer this worker has applied to (not blocked). */
  canViewWorkerPhoto(viewerId: string, workerId: string): Promise<boolean>;
}

export function workerApplyReady(p: WorkerProfileRecord | null): boolean {
  return Boolean(p && p.locality && p.pincode &&
    p.categories.length >= 1 && p.categories.length <= 5 &&
    p.languages.length >= 1 && p.experience_level &&
    p.availability.length >= 1);
}
export function employerPostReady(p: EmployerProfileRecord | null): boolean {
  return Boolean(p && p.employer_type && p.public_name && p.locality &&
    p.safety_declaration_at);
}

const WORKER_COLS = `wp.user_id, wp.locality, wp.pincode, wp.travel_radius_km,
  wp.categories, wp.languages, wp.skills, wp.experience_level, wp.about,
  wp.education, wp.expected_daily_pay_paise, wp.has_two_wheeler,
  wp.has_smartphone, wp.has_driving_licence, u.display_name,
  u.rating_avg, u.rating_count, pp.updated_at AS photo_updated_at`;
const EMPLOYER_COLS = `ep.user_id, ep.employer_type, ep.public_name,
  ep.business_category, ep.locality, ep.contact_person_name, ep.about,
  ep.safety_declaration_at, u.rating_avg, u.rating_count, pp.updated_at AS photo_updated_at`;

type Row = Record<string, unknown>;
const str = (v: unknown): string | null => (v == null ? null : String(v));
const bool = (v: unknown): boolean | null => (v == null ? null : Boolean(v));
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

function toWorker(row: Row, availability: AvailabilitySlot[]): WorkerProfileRecord {
  return {
    user_id: String(row.user_id),
    display_name: str(row.display_name),
    locality: str(row.locality),
    pincode: str(row.pincode),
    travel_radius_km: Number(row.travel_radius_km ?? 5),
    categories: arr(row.categories),
    languages: arr(row.languages),
    skills: arr(row.skills),
    experience_level: (str(row.experience_level) as WorkerProfileRecord["experience_level"]),
    about: str(row.about),
    education: str(row.education),
    expected_daily_pay_paise: row.expected_daily_pay_paise == null
      ? null : Number(row.expected_daily_pay_paise),
    has_two_wheeler: bool(row.has_two_wheeler),
    has_smartphone: bool(row.has_smartphone),
    has_driving_licence: bool(row.has_driving_licence),
    availability,
    rating_avg: row.rating_avg == null ? null : Number(row.rating_avg),
    rating_count: Number(row.rating_count ?? 0),
    photo_updated_at: row.photo_updated_at == null
      ? null : new Date(row.photo_updated_at as string).toISOString()
  };
}
function toEmployer(row: Row): EmployerProfileRecord {
  return {
    user_id: String(row.user_id),
    employer_type: str(row.employer_type) as EmployerProfileRecord["employer_type"],
    public_name: str(row.public_name),
    business_category: str(row.business_category),
    locality: str(row.locality),
    contact_person_name: str(row.contact_person_name),
    about: str(row.about),
    safety_declaration_at: row.safety_declaration_at == null
      ? null : new Date(row.safety_declaration_at as string).toISOString(),
    rating_avg: row.rating_avg == null ? null : Number(row.rating_avg),
    rating_count: Number(row.rating_count ?? 0),
    photo_updated_at: row.photo_updated_at == null
      ? null : new Date(row.photo_updated_at as string).toISOString()
  };
}
const INTENT_ROLE = { work: "worker", hire: "employer", both: "both" } as const;
const ROLE_INTENT = { worker: "work", employer: "hire", both: "both" } as const;

export class PgProfilesV1Repository implements ProfilesV1Repository {
  constructor(private pool: DbPool) {}

  private async availability(userId: string): Promise<AvailabilitySlot[]> {
    const r = await this.pool.query(
      `SELECT weekday, slot FROM availability WHERE user_id = $1
       ORDER BY weekday, CASE slot WHEN 'morning' THEN 0 WHEN 'afternoon' THEN 1
         WHEN 'evening' THEN 2 ELSE 3 END`, [userId]);
    return (r.rows as Row[]).map((row) => ({
      weekday: Number(row.weekday), slot: String(row.slot) as Slot
    }));
  }

  async getQuickStart(userId: string): Promise<QuickStartState | null> {
    const r = await this.pool.query(
      `SELECT display_name, role, preferred_language, adult_confirmed_at, area
       FROM users WHERE id = $1 AND deleted_at IS NULL`, [userId]);
    const row = r.rows[0] as Row | undefined;
    if (!row) return null;
    const state: QuickStartState = {
      display_name: str(row.display_name),
      intent: ROLE_INTENT[String(row.role) as keyof typeof ROLE_INTENT] ?? "work",
      adult_confirmed: row.adult_confirmed_at != null,
      preferred_language: str(row.preferred_language),
      area: str(row.area),
      complete: false
    };
    state.complete = Boolean(state.display_name && state.adult_confirmed &&
      state.preferred_language && state.area);
    return state;
  }

  async putQuickStart(userId: string, input: QuickStartInput): Promise<QuickStartState> {
    const r = await this.pool.query(
      `UPDATE users SET display_name = $2, role = $3, preferred_language = $4,
         area = $5, adult_confirmed_at = COALESCE(adult_confirmed_at, now()),
         updated_at = now()
       WHERE id = $1 AND deleted_at IS NULL RETURNING id`,
      [userId, input.display_name, INTENT_ROLE[input.intent],
        input.preferred_language, input.area]);
    if (!r.rows[0]) throw new ApiError(404, "PROFILE_NOT_FOUND", "Profile not found");
    return (await this.getQuickStart(userId))!;
  }

  async getWorkerProfile(userId: string): Promise<WorkerProfileRecord | null> {
    const r = await this.pool.query(
      `SELECT ${WORKER_COLS} FROM worker_profiles wp
       JOIN users u ON u.id = wp.user_id
       LEFT JOIN profile_photos pp ON pp.user_id = wp.user_id AND pp.kind = 'worker'
       WHERE wp.user_id = $1 AND u.deleted_at IS NULL`, [userId]);
    if (!r.rows[0]) return null;
    const profile = toWorker(r.rows[0] as Row, await this.availability(userId));
    profile.certificates = await selectCertificates(this.pool, userId);
    return profile;
  }

  async putWorkerProfile(userId: string, i: WorkerProfileInput): Promise<WorkerProfileRecord> {
    if (i.display_name) {
      await this.pool.query(
        "UPDATE users SET display_name = $2, updated_at = now() WHERE id = $1 AND deleted_at IS NULL",
        [userId, i.display_name]);
    }
    await this.pool.query(
      `INSERT INTO worker_profiles (user_id, locality, pincode, travel_radius_km,
         categories, languages, skills, experience_level, about, education,
         expected_daily_pay_paise, has_two_wheeler, has_smartphone, has_driving_licence)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (user_id) DO UPDATE SET locality = EXCLUDED.locality,
         pincode = EXCLUDED.pincode, travel_radius_km = EXCLUDED.travel_radius_km,
         categories = EXCLUDED.categories, languages = EXCLUDED.languages,
         skills = EXCLUDED.skills, experience_level = EXCLUDED.experience_level,
         about = EXCLUDED.about, education = EXCLUDED.education,
         expected_daily_pay_paise = EXCLUDED.expected_daily_pay_paise,
         has_two_wheeler = EXCLUDED.has_two_wheeler,
         has_smartphone = EXCLUDED.has_smartphone,
         has_driving_licence = EXCLUDED.has_driving_licence, updated_at = now()`,
      [userId, i.locality, i.pincode, i.travel_radius_km, i.categories,
        i.languages, i.skills, i.experience_level, i.about, i.education,
        i.expected_daily_pay_paise, i.has_two_wheeler, i.has_smartphone,
        i.has_driving_licence]);
    return (await this.getWorkerProfile(userId))!;
  }

  async putAvailability(userId: string, slots: AvailabilitySlot[]): Promise<AvailabilitySlot[]> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM availability WHERE user_id = $1", [userId]);
      for (const s of slots) {
        await client.query(
          "INSERT INTO availability (user_id, weekday, slot) VALUES ($1,$2,$3)",
          [userId, s.weekday, s.slot]);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return this.availability(userId);
  }

  async getEmployerProfile(userId: string): Promise<EmployerProfileRecord | null> {
    const r = await this.pool.query(
      `SELECT ${EMPLOYER_COLS} FROM employer_profiles ep
       JOIN users u ON u.id = ep.user_id
       LEFT JOIN profile_photos pp ON pp.user_id = ep.user_id AND pp.kind = 'employer'
       WHERE ep.user_id = $1 AND u.deleted_at IS NULL`, [userId]);
    return r.rows[0] ? toEmployer(r.rows[0] as Row) : null;
  }

  async putEmployerProfile(userId: string, i: EmployerProfileInput): Promise<EmployerProfileRecord> {
    await this.pool.query(
      `INSERT INTO employer_profiles (user_id, employer_type, public_name,
         business_category, locality, contact_person_name, about, safety_declaration_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7, CASE WHEN $8 THEN now() ELSE NULL END)
       ON CONFLICT (user_id) DO UPDATE SET employer_type = EXCLUDED.employer_type,
         public_name = EXCLUDED.public_name,
         business_category = EXCLUDED.business_category,
         locality = EXCLUDED.locality,
         contact_person_name = EXCLUDED.contact_person_name,
         about = EXCLUDED.about,
         safety_declaration_at = CASE WHEN $8
           THEN COALESCE(employer_profiles.safety_declaration_at, now()) ELSE NULL END,
         updated_at = now()`,
      [userId, i.employer_type, i.public_name, i.business_category, i.locality,
        i.contact_person_name, i.about, i.safety_declaration]);
    return (await this.getEmployerProfile(userId))!;
  }

  async getApplicationWorkerProfile(
    applicationId: string, employerId: string
  ): Promise<WorkerProfileRecord> {
    const app = await this.pool.query(
      `SELECT a.worker_id, j.employer_id FROM applications a
       JOIN jobs j ON j.id = a.job_id
       WHERE a.id = $1 AND j.deleted_at IS NULL`, [applicationId]);
    const row = app.rows[0] as Row | undefined;
    if (!row) throw new ApiError(404, "APPLICATION_NOT_FOUND", "Application not found");
    if (String(row.employer_id) !== employerId) {
      throw new ApiError(403, "APPLICATION_NOT_OWNED",
        "You can only view applicants for your own jobs");
    }
    const blocked = await this.pool.query(
      `SELECT 1 FROM blocks WHERE (blocker_id = $1 AND blocked_id = $2)
         OR (blocker_id = $2 AND blocked_id = $1)`,
      [employerId, String(row.worker_id)]);
    if (blocked.rows[0]) throw new ApiError(403, "BLOCKED", "This profile is not available");
    const profile = await this.getWorkerProfile(String(row.worker_id));
    if (profile) return profile;
    // Applicant without a v1 profile yet: minimal record, still allowlisted.
    const user = await this.pool.query(
      "SELECT display_name, area, rating_avg, rating_count FROM users WHERE id = $1",
      [String(row.worker_id)]);
    const u = (user.rows[0] ?? {}) as Row;
    const minimal = toWorker({
      user_id: row.worker_id, display_name: u.display_name, locality: u.area,
      travel_radius_km: 5, categories: [], languages: [], skills: [],
      rating_avg: u.rating_avg, rating_count: u.rating_count
    }, []);
    minimal.certificates =
      await selectCertificates(this.pool, String(row.worker_id));
    return minimal;
  }

  async getPublicEmployerProfile(employerId: string): Promise<EmployerProfileRecord | null> {
    return this.getEmployerProfile(employerId);
  }

  async createReport(reporterId: string, i: ReportInput): Promise<{ id: string; status: string }> {
    let reported = i.reported_user_id ?? null;
    if (i.job_id) {
      const r = await this.pool.query(
        "SELECT employer_id FROM jobs WHERE id = $1 AND deleted_at IS NULL", [i.job_id]);
      if (!r.rows[0]) throw new ApiError(404, "JOB_NOT_FOUND", "Job not found");
      reported ??= String((r.rows[0] as Row).employer_id);
    }
    if (i.application_id) {
      const r = await this.pool.query(
        `SELECT a.worker_id, j.employer_id FROM applications a
         JOIN jobs j ON j.id = a.job_id WHERE a.id = $1`, [i.application_id]);
      if (!r.rows[0]) throw new ApiError(404, "APPLICATION_NOT_FOUND", "Application not found");
      const row = r.rows[0] as Row;
      if (reporterId !== String(row.worker_id) && reporterId !== String(row.employer_id)) {
        throw new ApiError(403, "REPORT_FORBIDDEN", "You are not part of this application");
      }
      reported ??= reporterId === String(row.worker_id)
        ? String(row.employer_id) : String(row.worker_id);
    }
    if (reported === reporterId) {
      throw new ApiError(400, "CANNOT_REPORT_SELF", "You cannot report yourself");
    }
    if (reported) {
      const r = await this.pool.query(
        "SELECT 1 FROM users WHERE id = $1 AND deleted_at IS NULL", [reported]);
      if (!r.rows[0]) throw new ApiError(404, "USER_NOT_FOUND", "User not found");
    }
    const inserted = await this.pool.query(
      `INSERT INTO reports (reporter_id, reported_user_id, job_id, application_id, reason, details)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, status`,
      [reporterId, reported, i.job_id ?? null, i.application_id ?? null,
        i.reason, i.details ?? null]);
    const row = inserted.rows[0] as Row;
    return { id: String(row.id), status: String(row.status) };
  }

  async blockUser(blockerId: string, blockedId: string): Promise<void> {
    const r = await this.pool.query(
      "SELECT 1 FROM users WHERE id = $1 AND deleted_at IS NULL", [blockedId]);
    if (!r.rows[0]) throw new ApiError(404, "USER_NOT_FOUND", "User not found");
    await this.pool.query(
      `INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)
       ON CONFLICT DO NOTHING`, [blockerId, blockedId]);
  }

  async unblockUser(blockerId: string, blockedId: string): Promise<void> {
    await this.pool.query(
      "DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2",
      [blockerId, blockedId]);
  }

  async listBlocks(blockerId: string): Promise<Array<{ user_id: string; first_name: string | null }>> {
    const r = await this.pool.query(
      `SELECT b.blocked_id, u.display_name FROM blocks b
       JOIN users u ON u.id = b.blocked_id WHERE b.blocker_id = $1
       ORDER BY b.created_at DESC`, [blockerId]);
    return (r.rows as Row[]).map((row) => ({
      user_id: String(row.blocked_id),
      first_name: str(row.display_name)?.trim().split(/\s+/)[0] ?? null
    }));
  }
  async putPhoto(userId: string, kind: PhotoKind, photo: CleanPhoto) {
    const r = await this.pool.query(
      `INSERT INTO profile_photos (user_id, kind, content_type, data)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (user_id, kind) DO UPDATE SET
         content_type = EXCLUDED.content_type, data = EXCLUDED.data,
         updated_at = now()
       RETURNING updated_at`,
      [userId, kind, photo.contentType, photo.data]);
    return { updated_at: new Date((r.rows[0] as Row).updated_at as string).toISOString() };
  }

  async deletePhoto(userId: string, kind: PhotoKind): Promise<boolean> {
    const r = await this.pool.query(
      "DELETE FROM profile_photos WHERE user_id = $1 AND kind = $2 RETURNING user_id",
      [userId, kind]);
    return Boolean(r.rows[0]);
  }

  async getPhoto(userId: string, kind: PhotoKind): Promise<StoredPhoto | null> {
    const r = await this.pool.query(
      `SELECT p.content_type, p.data, p.updated_at FROM profile_photos p
       JOIN users u ON u.id = p.user_id
       WHERE p.user_id = $1 AND p.kind = $2 AND u.deleted_at IS NULL`,
      [userId, kind]);
    const row = r.rows[0] as Row | undefined;
    if (!row) return null;
    return {
      contentType: String(row.content_type),
      data: row.data as Buffer,
      updated_at: new Date(row.updated_at as string).toISOString()
    };
  }

  async canViewWorkerPhoto(viewerId: string, workerId: string): Promise<boolean> {
    if (viewerId === workerId) return true;
    const r = await this.pool.query(
      `SELECT 1 FROM applications a JOIN jobs j ON j.id = a.job_id
       WHERE a.worker_id = $2 AND j.employer_id = $1
         AND a.status IN ('applied','shortlisted','offered','hired','completed')
         AND NOT EXISTS (SELECT 1 FROM blocks b
           WHERE (b.blocker_id = $1 AND b.blocked_id = $2)
              OR (b.blocker_id = $2 AND b.blocked_id = $1))
       LIMIT 1`, [viewerId, workerId]);
    return Boolean(r.rows[0]);
  }
}
