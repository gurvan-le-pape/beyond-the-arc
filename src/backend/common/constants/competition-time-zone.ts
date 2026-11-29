// src/backend/common/constants/competition-time-zone.ts

/**
 * The competition's own time zone. Match instants are stored in UTC; a date
 * filter such as `2026-02-05` means the French calendar day, so its bounds
 * are computed in this zone, not the server's.
 *
 * The same identifier is declared once per language: here, in the frontend's
 * `shared/utils/helpers/date-helpers.ts` and in the scheduler's
 * `db/python/utils/schedule_utils.py`. A change touches all three. See
 * `docs/architecture.md`.
 */
export const COMPETITION_TIME_ZONE = "Europe/Paris";
