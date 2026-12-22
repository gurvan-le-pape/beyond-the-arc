// apps/frontend/app/version.json/route.ts

// Read when the request comes, not at build: the image sets GIT_SHA on its
// last layer (docker/frontend/Dockerfile), after the build.
export const dynamic = "force-dynamic";

/**
 * Names the commit the running image was built from, "dev" outside an image
 * CI built. The dot in the path keeps the request out of the locale proxy.
 *
 * @returns `{ commit }`, never cached
 */
export function GET(): Response {
  return Response.json(
    { commit: process.env.GIT_SHA ?? "dev" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
