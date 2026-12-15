// apps/frontend/features/organizations/utils/organiser.ts
import type { Committee } from "@/features/organizations/committees/types/Committee";
import type { League } from "@/features/organizations/leagues/types/League";
import { normalizeString } from "@/shared/utils/normalizeString";

import { normalizeDepartmentCode } from "./normalizeDepartmentCode";
import { regionShapeCode } from "./regionShapeCode";

/** A league or committee, as a list beside a map of France shows it. */
export interface Organiser {
  readonly id: number;
  /** The region's name for a league, the department's for a committee. */
  readonly name: string;
  /** The map shape it covers: a region code, or a department number ("1", "2A"). */
  readonly code: string | undefined;
  /** For a committee, the region of its league, which groups the list. */
  readonly group?: string;
}

/**
 * A committee's department number as shown and as the map keys it: "1",
 * "2A", never "01".
 *
 * @param committee - the committee
 * @returns the department number without leading zeros
 */
export function departmentCode(committee: Pick<Committee, "department">) {
  return normalizeDepartmentCode(committee.department.code);
}

/**
 * A committee as a list or a picker names it: its department, number first —
 * "69 · Rhône". The federation's own name ("COMITE DU RHONE…") is for its
 * page's header only.
 *
 * @param committee - the committee
 * @returns the label
 */
export function committeeLabel(
  committee: Pick<Committee, "department">,
): string {
  return `${departmentCode(committee)} · ${committee.department.name}`;
}

/**
 * A league as an organiser, keyed by its region's map shape.
 *
 * @param league - the league
 * @returns the organiser; `code` is undefined for a region with no shape
 */
export function organiserFromLeague(league: League): Organiser {
  return {
    id: league.id,
    name: league.region.name,
    code: regionShapeCode(league.region.name),
  };
}

/**
 * A committee as an organiser, keyed by its department number.
 *
 * @param committee - the committee
 * @param group - the region of its league, which groups the list
 * @returns the organiser
 */
export function organiserFromCommittee(
  committee: Committee,
  group?: string,
): Organiser {
  return {
    id: committee.id,
    name: committee.department.name,
    code: departmentCode(committee),
    group,
  };
}

/**
 * Department order: 1, 2, 2A, 2B, 3 … 95. The number decides, then the
 * Corsican letter.
 *
 * @param a - a department number as shown
 * @param b - another
 * @returns negative, zero or positive, as `Array.prototype.sort` expects
 */
export function compareDepartments(a = "", b = ""): number {
  return Number.parseInt(a, 10) - Number.parseInt(b, 10) || a.localeCompare(b);
}

/**
 * Whether a department matches a search: its number exactly, leading zeros
 * aside, or part of its name, case and accents aside.
 *
 * @param department - the department number as shown, and its name
 * @param folded - the search, already trimmed and folded by `normalizeString`
 * @returns true when the department matches
 */
export function matchesDepartment(
  department: { readonly code: string | undefined; readonly name: string },
  folded: string,
): boolean {
  return (
    department.code?.toLowerCase() === folded.replace(/^0+/, "") ||
    normalizeString(department.name).includes(folded)
  );
}
