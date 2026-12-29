# Profile photos

Worker and employer (premises) photos: add, change and remove from the
profile screens on web and mobile. Optional, never required to apply
or post.

## Storage choice

Photos are stored in Postgres (`profile_photos`, migration
`0011_profile_photos.sql`), one row per user per kind, capped at 2 MB.
No external object-storage account, credentials or new env vars are
needed, and removal/account deletion is a single row delete. Revisit
object storage only if photo volume makes database storage hurt; the
API shape (`photo_url`) would not change.

## Rules

- JPEG, PNG or WebP only, validated by file content, max 2 MB and
  4096x4096 / 16 MP (dimensions read from headers, no full decode).
- Metadata (EXIF location/camera, text chunks) is stripped by the API
  before storage; clients also downscale on mobile.
- Worker photo: visible only to the worker and employers with a live
  application (applied/shortlisted/offered/hired/completed; access
  ends on withdraw/reject/decline, and when either side blocked the
  other). Served with auth, `Cache-Control: private, no-store`.
- Employer photo: upload and public view both require an employer
  profile to exist; then public, like the employer public profile.
- No photo: initials avatar everywhere.
- Removing deletes the stored bytes; account deletion deletes photos
  in the same transaction.

## Before merging

Migration `0011_profile_photos.sql` is idempotent (`IF NOT EXISTS`),
so ordering is safe, but still run it on every database the API can
reach and record it in `schema_migrations`, like earlier migrations.
