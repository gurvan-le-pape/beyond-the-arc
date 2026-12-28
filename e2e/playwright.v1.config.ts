import config from "./playwright.config";

/** V1's journeys: in CI through a Traefik of its own (scripts/ci/boot-check.sh), and against staging. */
export default { ...config, testDir: "./v1" };
