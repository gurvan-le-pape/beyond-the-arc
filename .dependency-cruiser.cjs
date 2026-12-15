// Module-boundary rules, run once per application by the `contracts` job
// in .github/workflows/ci.yml, which `deploy` waits on. Type-only imports count, so a cycle
// that only exists at the type level fails too.

// The frontend's feature layers, lowest first (docs/frontend-conventions.md#feature-layers).
// A feature imports only from features on a lower layer; sub-features
// (competitions/championships) belong to their parent.
const FEATURE_LAYERS = [
  ["geography", "stats", "shot-chart"],
  ["organizations"],
  ["competitions"],
  ["matches"],
  ["teams", "players"],
  ["search", "site"],
];

const FEATURES = "^apps/frontend/features/";
const anyOf = (features) => `${FEATURES}(${features.join("|")})/`;

// One rule per layer: its features may not import a feature on the same
// layer or above, other than themselves.
const featureLayerRules = FEATURE_LAYERS.map((layer, index) => ({
  name: `feature-layer-${index + 1}`,
  comment:
    "A feature imports only from lower layers: move the code to the feature whose data it draws, or compose both in the page.",
  severity: "error",
  from: { path: anyOf(layer) },
  to: {
    path: anyOf(FEATURE_LAYERS.slice(index).flat()),
    pathNot: `${FEATURES}$1/`,
  },
}));

module.exports = {
  forbidden: [
    ...featureLayerRules,
    {
      name: "feature-has-a-layer",
      comment: "Every feature folder is listed in FEATURE_LAYERS.",
      severity: "error",
      from: {},
      to: { path: FEATURES, pathNot: anyOf(FEATURE_LAYERS.flat()) },
    },
    {
      name: "feature-has-a-layer-importing",
      comment: "Every feature folder is listed in FEATURE_LAYERS.",
      severity: "error",
      from: { path: FEATURES, pathNot: anyOf(FEATURE_LAYERS.flat()) },
      to: { path: FEATURES },
    },
    {
      name: "shared-not-to-features",
      comment: "shared/ sits below every feature and imports none of them.",
      severity: "error",
      from: { path: "^apps/frontend/shared/" },
      to: { path: FEATURES },
    },
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "shared-utils-not-to-components",
      comment:
        "Utilities sit below the UI; a util importing a component inverts that.",
      severity: "error",
      from: { path: "^apps/frontend/shared/utils" },
      to: { path: "^apps/frontend/shared/components" },
    },
    {
      name: "common-not-to-modules",
      comment:
        "common/ is shared by every feature module and depends on none of them.",
      severity: "error",
      from: { path: "^apps/backend/common" },
      to: { path: "^apps/backend/modules" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: {
      path: "(\\.next|dist|prisma/generated|\\.spec\\.tsx?$|\\.test\\.tsx?$)",
    },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      extensions: [".ts", ".tsx", ".js", ".mjs", ".json"],
    },
  },
};
