module.exports = {
  preset: "ts-jest",
  // TS151002 is ignored rather than acted on: setting `isolatedModules: true`
  // would make ts-jest transpile-only and stop type-checking the specs.
  // ts-jest emits specs as CommonJS whatever tsconfig says; `npm run typecheck`
  // checks them under the real config.
  transform: {
    "^.+\\.tsx?$": ["ts-jest", { diagnostics: { ignoreCodes: [151002] } }],
  },
  testEnvironment: "node",
  moduleFileExtensions: ["ts", "js", "json"],
  testMatch: ["**/*.spec.ts"],
  testPathIgnorePatterns: ["/node_modules/", "/dist/", "/test/integration/"],
  rootDir: ".",
  globalSetup: "<rootDir>/jest.globalSetup.js",
  moduleNameMapper: {
    "^@modules/(.*)$": "<rootDir>/modules/$1",
    "^@common/(.*)$": "<rootDir>/common/$1",
    // Exact keys, not `^prisma/(.*)$`. `prisma` is also a real npm package
    // with subpath exports — `prisma.config.ts` imports `prisma/config` — so a
    // wildcard here claims the package's entire namespace for the local
    // directory. It resolves today only because no `prisma/config.ts` exists;
    // adding one would silently shadow the package. Mirrors `paths` in
    // tsconfig.json and tsconfig.build.json, which must be kept in step.
    "^prisma/prisma\\.module$": "<rootDir>/prisma/prisma.module",
    "^prisma/prisma\\.service$": "<rootDir>/prisma/prisma.service",
  },
};
