import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import { requireAuth } from "../auth/auth.middleware";
import type { ProfilesRepository } from "./profiles.repository";

const profilePatchSchema = z.object({
  display_name: z.string().trim().min(1).max(60).optional(),
  area: z.string().trim().min(1).max(80).nullable().optional(),
  // Self-selected: a worker can switch to hiring (employer/both) without
  // a separate account. Role only gates employer endpoints for own jobs.
  role: z.enum(["worker", "employer", "both"]).optional()
}).strict().refine(
  (patch) => patch.display_name !== undefined || patch.area !== undefined || patch.role !== undefined,
  "Provide at least one profile field to update"
);

export function profilesRouter(repository: ProfilesRepository | undefined, jwtSecret: string): Router {
  const router = Router();
  router.use("/profile", requireAuth(jwtSecret));

  router.get("/profile/me", async (req, res, next) => {
    try {
      if (!repository) {
        throw new ApiError(503, "PROFILE_UNAVAILABLE", "Profile is temporarily unavailable");
      }
      const profile = await repository.getByUserId(req.auth!.userId);
      if (!profile) throw new ApiError(404, "PROFILE_NOT_FOUND", "Profile not found");
      res.json({ data: profile });
    } catch (error) {
      next(error);
    }
  });

  router.patch("/profile/me", async (req, res, next) => {
    try {
      const patch = profilePatchSchema.parse(req.body);
      if (!repository) {
        throw new ApiError(503, "PROFILE_UNAVAILABLE", "Profile is temporarily unavailable");
      }
      const profile = await repository.updateByUserId(req.auth!.userId, patch);
      if (!profile) throw new ApiError(404, "PROFILE_NOT_FOUND", "Profile not found");
      res.json({ data: profile });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

