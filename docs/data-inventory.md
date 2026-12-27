# Data inventory

Status: 27 Dec 2026. This inventory records personal data stored by the v2
API and the reason the service needs it. Retention periods that have not
been decided are marked as open rather than assumed.

| Data | Stored fields | Purpose | Access | Retention |
|---|---|---|---|---|
| Account | `users.phone_e164`, `users.role`, `users.display_name`, `users.area` | Sign-in, account profile, and marketplace actions | Account owner; phone is never included in guest job responses | Account lifecycle; detailed deletion policy open |
| OTP challenges | Phone HMAC, OTP HMAC, request IP HMAC, attempts, expiry, consumed time | Verify sign-in and limit abuse | API only; raw OTP and full phone are not returned | Expired challenge cleanup policy open |
| Refresh sessions | User ID, token HMAC, family, expiry, revocation timestamps | Maintain and revoke authenticated sessions | API only | Expiry/revocation cleanup policy open |
| Job applications | Application ID, job ID, worker ID, status, created/updated times | Let a worker apply to a job and withdraw an application; support later employer review | Applying worker and the job's employer through authenticated routes | Preserve status history; detailed retention policy open |

The applications slice does not store a new phone number, precise worker
location, or contact details. Job location remains in the jobs table and is
not included in the application response.
