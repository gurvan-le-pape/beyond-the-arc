// apps/frontend/shared/constants/organizationTypes.ts
export const OrganizationType = {
  LEAGUES: "leagues",
  COMMITTEES: "committees",
  CLUBS: "clubs",
} as const;

export const ORGANIZATION_TYPE_LIST = Object.values(OrganizationType);
export type OrganizationType =
  (typeof OrganizationType)[keyof typeof OrganizationType];
