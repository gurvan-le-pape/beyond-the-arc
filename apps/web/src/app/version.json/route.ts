// The image sets GIT_SHA after the build, so it is read on each request.
export const dynamic = "force-dynamic";

/** The health check: names the commit the image was built from, "dev" outside an image. */
export function GET(): Response {
  return Response.json(
    { commit: process.env.GIT_SHA ?? "dev" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
