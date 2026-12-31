import express, { Router, type Response } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import { requireAuth } from "../auth/auth.middleware";
import {
  LANGUAGES, SLOTS, WORK_CATEGORIES, employerPostReady, workerApplyReady,
  type EmployerProfileRecord, type ProfilesV1Repository, type WorkerProfileRecord
} from "./profiles-v1.repository";
import { cleanPhoto, MAX_PHOTO_BYTES, type PhotoKind } from "./photo";

const text = (max: number) => z.string().trim().min(1).max(max);
const nullableText = (max: number) => text(max).nullable().default(null);
const language = z.enum(LANGUAGES);

const quickStartSchema = z.object({
  display_name: text(60),
  intent: z.enum(["work", "hire", "both"]),
  adult_confirmed: z.literal(true, { message: "Confirm you are 18 or older" }),
  preferred_language: language,
  area: text(80)
}).strict();

const workerProfileSchema = z.object({
  display_name: text(60).optional(),
  locality: nullableText(80),
  pincode: z.string().regex(/^[1-9][0-9]{5}$/, "Enter a 6-digit pincode")
    .nullable().default(null),
  travel_radius_km: z.number().int().min(1).max(50).default(5),
  categories: z.array(z.enum(WORK_CATEGORIES)).max(5).default([]),
  languages: z.array(language).max(6).default([]),
  skills: z.array(text(40)).max(10).default([]),
  experience_level: z.enum(["new", "some", "experienced"]).nullable().default(null),
  about: z.string().trim().max(160).nullable().default(null),
  education: nullableText(80),
  expected_daily_pay_paise: z.number().int().min(0).max(10_000_000)
    .nullable().default(null),
  has_two_wheeler: z.boolean().nullable().default(null),
  has_smartphone: z.boolean().nullable().default(null),
  has_driving_licence: z.boolean().nullable().default(null)
}).strict().refine(
  (p) => new Set(p.categories).size === p.categories.length &&
    new Set(p.languages).size === p.languages.length,
  "Categories and languages cannot repeat"
).refine(
  // Licence badge is conditional: only asked/shown for driving work.
  (p) => p.has_driving_licence == null || p.categories.includes("driving"),
  "Driving licence applies only when driving is a chosen category"
);

const availabilitySchema = z.object({
  slots: z.array(z.object({
    weekday: z.number().int().min(0).max(6),
    slot: z.enum(SLOTS)
  }).strict()).max(28)
}).strict().refine(
  (a) => new Set(a.slots.map((s) => `${s.weekday}:${s.slot}`)).size === a.slots.length,
  "Availability slots cannot repeat"
);

const employerProfileSchema = z.object({
  employer_type: z.enum(["individual", "household", "business", "event"])
    .nullable().default(null),
  public_name: nullableText(80),
  business_category: nullableText(60),
  locality: nullableText(80),
  contact_person_name: nullableText(60),
  about: z.string().trim().max(300).nullable().default(null),
  safety_declaration: z.boolean().default(false)
}).strict();

const reportSchema = z.object({
  reported_user_id: z.string().uuid().optional(),
  job_id: z.string().uuid().optional(),
  application_id: z.string().uuid().optional(),
  reason: z.enum(["safety", "fraud", "harassment", "spam", "wrong_details", "other"]),
  details: z.string().trim().max(500).optional()
}).strict().refine(
  (r) => Boolean(r.reported_user_id || r.job_id || r.application_id),
  "Say who or what you are reporting"
);
const idParams = z.object({ id: z.string().uuid() });

const firstName = (name: string | null): string | null =>
  name?.trim().split(/\s+/)[0] || null;

/** Cache-busting relative URL, or null when no photo (initials fallback). */
export const photoUrl = (
  kind: PhotoKind, userId: string, updatedAt: string | null | undefined
): string | null => updatedAt
  ? `/api/v1/${kind === "worker" ? "workers" : "employers"}/${userId}/photo?v=${Date.parse(updatedAt)}`
  : null;

/** Own worker profile: everything the owner entered, never phone. */
export function ownWorkerProfile(p: WorkerProfileRecord) {
  return {
    display_name: p.display_name, locality: p.locality, pincode: p.pincode,
    travel_radius_km: p.travel_radius_km, categories: p.categories,
    languages: p.languages, skills: p.skills,
    experience_level: p.experience_level, about: p.about,
    education: p.education, expected_daily_pay_paise: p.expected_daily_pay_paise,
    has_two_wheeler: p.has_two_wheeler, has_smartphone: p.has_smartphone,
    has_driving_licence: p.has_driving_licence, availability: p.availability,
    photo_url: photoUrl("worker", p.user_id, p.photo_updated_at),
    certificates: p.certificates ?? [],
    apply_ready: workerApplyReady(p)
  };
}

/**
 * Employer view of an applicant. Explicit allowlist: first name and
 * locality only — no phone, no last name, no pincode, no exact location,
 * at any application stage. Contact details flow only through the
 * confirmed-hire path, never through profiles.
 */
export function publicWorkerProfile(p: WorkerProfileRecord) {
  return {
    user_id: p.user_id,
    first_name: firstName(p.display_name),
    locality: p.locality,
    travel_radius_km: p.travel_radius_km,
    categories: p.categories,
    languages: p.languages,
    skills: p.skills,
    experience_level: p.experience_level,
    about: p.about,
    education: p.education,
    expected_daily_pay_paise: p.expected_daily_pay_paise,
    availability: p.availability,
    badges: {
      two_wheeler: p.has_two_wheeler === true,
      driving_licence: p.has_driving_licence === true &&
        p.categories.includes("driving")
    },
    rating_avg: p.rating_avg ?? null,
    rating_count: p.rating_count ?? 0,
    // Self-reported badges; each carries verified/verification_label
    // so clients label unverified ones instead of implying a check.
    certificates: p.certificates ?? [],
    photo_url: photoUrl("worker", p.user_id, p.photo_updated_at)
  };
}

export function ownEmployerProfile(p: EmployerProfileRecord) {
  return {
    user_id: p.user_id,
    employer_type: p.employer_type, public_name: p.public_name,
    business_category: p.business_category, locality: p.locality,
    contact_person_name: p.contact_person_name, about: p.about,
    safety_declaration: p.safety_declaration_at != null,
    photo_url: photoUrl("employer", p.user_id, p.photo_updated_at),
    post_ready: employerPostReady(p)
  };
}

/** Worker view of an employer. Allowlist: no phone, contact first name only. */
export function publicEmployerProfile(p: EmployerProfileRecord) {
  return {
    user_id: p.user_id,
    employer_type: p.employer_type,
    public_name: p.public_name,
    business_category: p.business_category,
    locality: p.locality,
    contact_first_name: firstName(p.contact_person_name),
    about: p.about,
    safety_declared: p.safety_declaration_at != null,
    rating_avg: p.rating_avg ?? null,
    rating_count: p.rating_count ?? 0,
    photo_url: photoUrl("employer", p.user_id, p.photo_updated_at)
  };
}

export function profilesV1Router(
  repository: ProfilesV1Repository | undefined, jwtSecret: string
): Router {
  const router = Router();
  const auth = requireAuth(jwtSecret);
  const repo = (): ProfilesV1Repository => {
    if (!repository) {
      throw new ApiError(503, "PROFILE_UNAVAILABLE", "Profiles are temporarily unavailable");
    }
    return repository;
  };

  router.get("/me/quick-start", auth, async (req, res, next) => {
    try {
      const state = await repo().getQuickStart(req.auth!.userId);
      if (!state) throw new ApiError(404, "PROFILE_NOT_FOUND", "Profile not found");
      res.json({ data: state });
    } catch (error) { next(error); }
  });

  router.put("/me/quick-start", auth, async (req, res, next) => {
    try {
      const input = quickStartSchema.parse(req.body);
      res.json({ data: await repo().putQuickStart(req.auth!.userId, input) });
    } catch (error) { next(error); }
  });

  router.get("/me/worker-profile", auth, async (req, res, next) => {
    try {
      const profile = await repo().getWorkerProfile(req.auth!.userId);
      res.json({ data: profile ? ownWorkerProfile(profile) : null,
        apply_ready: workerApplyReady(profile) });
    } catch (error) { next(error); }
  });

  router.put("/me/worker-profile", auth, async (req, res, next) => {
    try {
      const input = workerProfileSchema.parse(req.body);
      const profile = await repo().putWorkerProfile(req.auth!.userId, input);
      res.json({ data: ownWorkerProfile(profile) });
    } catch (error) { next(error); }
  });

  router.put("/me/availability", auth, async (req, res, next) => {
    try {
      const { slots } = availabilitySchema.parse(req.body);
      const saved = await repo().putAvailability(req.auth!.userId, slots);
      const profile = await repo().getWorkerProfile(req.auth!.userId);
      res.json({ data: { slots: saved, apply_ready: workerApplyReady(profile) } });
    } catch (error) { next(error); }
  });

  router.get("/me/employer-profile", auth, async (req, res, next) => {
    try {
      const profile = await repo().getEmployerProfile(req.auth!.userId);
      res.json({ data: profile ? ownEmployerProfile(profile) : null,
        post_ready: employerPostReady(profile) });
    } catch (error) { next(error); }
  });

  router.put("/me/employer-profile", auth, async (req, res, next) => {
    try {
      const input = employerProfileSchema.parse(req.body);
      const profile = await repo().putEmployerProfile(req.auth!.userId, input);
      res.json({ data: ownEmployerProfile(profile) });
    } catch (error) { next(error); }
  });

  router.get("/applications/:id/worker-profile", auth, async (req, res, next) => {
    try {
      const { id } = idParams.parse(req.params);
      const profile = await repo().getApplicationWorkerProfile(id, req.auth!.userId);
      res.json({ data: publicWorkerProfile(profile) });
    } catch (error) { next(error); }
  });

  router.get("/employers/:id", auth, async (req, res, next) => {
    try {
      const { id } = idParams.parse(req.params);
      const profile = await repo().getPublicEmployerProfile(id);
      if (!profile || !profile.public_name) {
        throw new ApiError(404, "EMPLOYER_NOT_FOUND", "Employer profile not found");
      }
      res.json({ data: publicEmployerProfile(profile) });
    } catch (error) { next(error); }
  });

  router.post("/reports", auth, async (req, res, next) => {
    try {
      const input = reportSchema.parse(req.body);
      if (input.reported_user_id === req.auth!.userId) {
        throw new ApiError(400, "CANNOT_REPORT_SELF", "You cannot report yourself");
      }
      res.status(201).json({ data: await repo().createReport(req.auth!.userId, input) });
    } catch (error) { next(error); }
  });

  router.post("/blocks/:id", auth, async (req, res, next) => {
    try {
      const { id } = idParams.parse(req.params);
      if (id === req.auth!.userId) {
        throw new ApiError(400, "CANNOT_BLOCK_SELF", "You cannot block yourself");
      }
      await repo().blockUser(req.auth!.userId, id);
      res.status(201).json({ data: { blocked_user_id: id } });
    } catch (error) { next(error); }
  });

  router.delete("/blocks/:id", auth, async (req, res, next) => {
    try {
      const { id } = idParams.parse(req.params);
      await repo().unblockUser(req.auth!.userId, id);
      res.json({ data: { unblocked_user_id: id } });
    } catch (error) { next(error); }
  });

  router.get("/me/blocks", auth, async (req, res, next) => {
    try {
      res.json({ data: await repo().listBlocks(req.auth!.userId) });
    } catch (error) { next(error); }
  });

  // --- Profile photos -------------------------------------------------
  // Upload/change: raw image bytes (JPEG/PNG/WebP, <= 2 MB). Metadata
  // is stripped server-side; replacing overwrites the single stored row.
  const upload = express.raw({ type: ["image/jpeg", "image/png", "image/webp"],
    limit: MAX_PHOTO_BYTES });
  const sendPhoto = (res: Response,
      photo: { contentType: string; data: Buffer }, isWorker = false) => {
    res.setHeader("Content-Type", photo.contentType);
    // Worker photos are access-controlled and access can end
    // (withdraw/reject), so never let caches keep serving them.
    res.setHeader("Cache-Control", isWorker
      ? "private, no-store" : "private, max-age=86400");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(photo.data);
  };
  for (const kind of ["worker", "employer"] as const) {
    router.put(`/me/${kind}-profile/photo`, auth, upload, async (req, res, next) => {
      try {
        if (kind === "employer" &&
            !await repo().getEmployerProfile(req.auth!.userId)) {
          throw new ApiError(404, "EMPLOYER_PROFILE_NOT_FOUND",
            "Create your employer profile before adding a photo");
        }
        const photo = cleanPhoto(req.body as Buffer);
        const { updated_at } = await repo().putPhoto(req.auth!.userId, kind, photo);
        res.json({ data: { photo_url: photoUrl(kind, req.auth!.userId, updated_at) } });
      } catch (error) { next(error); }
    });
    router.delete(`/me/${kind}-profile/photo`, auth, async (req, res, next) => {
      try {
        await repo().deletePhoto(req.auth!.userId, kind);
        res.json({ data: { photo_url: null } });
      } catch (error) { next(error); }
    });
  }
  // Worker photo: self or an employer they applied to. Never public.
  router.get("/workers/:id/photo", auth, async (req, res, next) => {
    try {
      const { id } = idParams.parse(req.params);
      if (!await repo().canViewWorkerPhoto(req.auth!.userId, id)) {
        throw new ApiError(404, "PHOTO_NOT_FOUND", "Photo not found");
      }
      const photo = await repo().getPhoto(id, "worker");
      if (!photo) throw new ApiError(404, "PHOTO_NOT_FOUND", "Photo not found");
      sendPhoto(res, photo, true);
    } catch (error) { next(error); }
  });
  // Employer/premises photo: public, like the employer profile itself.
  router.get("/employers/:id/photo", async (req, res, next) => {
    try {
      const { id } = idParams.parse(req.params);
      if (!await repo().getPublicEmployerProfile(id)) {
        throw new ApiError(404, "PHOTO_NOT_FOUND", "Photo not found");
      }
      const photo = await repo().getPhoto(id, "employer");
      if (!photo) throw new ApiError(404, "PHOTO_NOT_FOUND", "Photo not found");
      sendPhoto(res, photo);
    } catch (error) { next(error); }
  });

  return router;
}
