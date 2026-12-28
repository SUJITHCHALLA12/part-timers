import type { DbPool } from "../../db";
import type { Role } from "../auth/auth.repository";

export interface Profile {
  id: string;
  role: Role;
  display_name: string | null;
  area: string | null;
}

export interface ProfilePatch {
  display_name?: string;
  area?: string | null;
  role?: Role;
}

export interface ProfilesRepository {
  getByUserId(userId: string): Promise<Profile | null>;
  updateByUserId(userId: string, patch: ProfilePatch): Promise<Profile | null>;
}

interface ProfileRow {
  id: string;
  role: Role;
  display_name: string | null;
  area: string | null;
}

function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    role: row.role,
    display_name: row.display_name,
    area: row.area
  };
}

export class PgProfilesRepository implements ProfilesRepository {
  constructor(private pool: DbPool) {}

  async getByUserId(userId: string): Promise<Profile | null> {
    const result = await this.pool.query(
      `SELECT id, role, display_name, area
       FROM users
       WHERE id = $1 AND deleted_at IS NULL`,
      [userId]
    );
    return result.rows[0] ? toProfile(result.rows[0] as ProfileRow) : null;
  }

  async updateByUserId(userId: string, patch: ProfilePatch): Promise<Profile | null> {
    const result = await this.pool.query(
      `UPDATE users
       SET display_name = CASE WHEN $2::boolean THEN $3::text ELSE display_name END,
           area = CASE WHEN $4::boolean THEN $5::text ELSE area END,
           role = CASE WHEN $6::boolean THEN $7::text ELSE role END,
           updated_at = now()
       WHERE id = $1 AND deleted_at IS NULL
       RETURNING id, role, display_name, area`,
      [
        userId,
        patch.display_name !== undefined,
        patch.display_name ?? null,
        patch.area !== undefined,
        patch.area ?? null,
        patch.role !== undefined,
        patch.role ?? null
      ]
    );
    return result.rows[0] ? toProfile(result.rows[0] as ProfileRow) : null;
  }
}


