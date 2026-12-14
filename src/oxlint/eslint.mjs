/**
 * `createOxlintConfig`, exported from `@piplup/code-infra/oxlint/eslint` rather than
 * `@piplup/code-infra/oxlint`, because it loads ESLint: projects without `eslint` can load the
 * presets, `combine` and `rules`.
 */
export { createOxlintConfig } from './create-config.mjs';
