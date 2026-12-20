// apps/frontend/shared/utils/ageInYears.ts
/**
 * Whole years from a calendar birthdate to a day, the way people count age:
 * one more on the birthday itself, not before.
 *
 * Calendar fields are compared, not a duration divided by 365.25, which
 * drifts against where the leap days fall and turns the age a day early. A
 * 29 February birthday counts from 1 March in a common year.
 *
 * @param birthdate - a `YYYY-MM-DD` calendar date, as the API sends it
 * @param today - the day to measure at, read in local time
 * @returns the age in whole years; negative if `birthdate` is after `today`
 */
export function ageInYears(birthdate: string, today: Date): number {
  const [year, month, day] = birthdate.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const beforeBirthday =
    today.getMonth() + 1 < month ||
    (today.getMonth() + 1 === month && today.getDate() < day);
  return today.getFullYear() - year - (beforeBirthday ? 1 : 0);
}
