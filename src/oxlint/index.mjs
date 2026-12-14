export { combine } from './combine.mjs';
export { presets } from './presets.mjs';
export { rules } from './rules.mjs';

/**
 * Builds an oxlint config from an ESLint config: see ./create-config.mjs. Loaded on the first call,
 * because it loads ESLint, which the presets, `combine` and `rules` don't need.
 * @type {typeof import('./create-config.mjs').createOxlintConfig}
 */
export const createOxlintConfig = async (...args) => {
  const { createOxlintConfig: create } = await import('./create-config.mjs');
  return create(...args);
};
