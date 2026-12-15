// apps/frontend/shared/types/css.d.ts

/**
 * Lets stylesheets be side-effect imports under `noUncheckedSideEffectImports`
 * without turning the check off. A typo'd path still type-checks; `next build`
 * catches it. No default export: stylesheets here are never CSS Modules.
 */
declare module "*.css";
