module.exports = {
  // TS151002 asks for isolatedModules, which would stop ts-jest from checking types.
  transform: {
    "^.+\\.ts$": ["ts-jest", { diagnostics: { ignoreCodes: [151002] } }],
  },
  testEnvironment: "node",
  testMatch: ["<rootDir>/test/**/*.spec.ts"],
};
