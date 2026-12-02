// src/frontend/middleware.ts
import createMiddleware from "next-intl/middleware";

import { routing } from "./navigation";

export default createMiddleware(routing);

export const config = {
  // Every page path, with or without a locale prefix; not Next's own files or
  // anything with a dot (static assets, robots.txt, sitemap.xml). No route has
  // a dot in it: ids are numeric. Next requires the matcher to be a literal.
  matcher: ["/", "/((?!_next|.*[.].*).*)"],
};
