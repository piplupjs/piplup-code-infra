/**
 * What depends on the project rather than on its lint rules, added to an oxlint config or preset.
 * It doesn't load ESLint.
 */
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';

import { isEnabled, isTypeAware } from './rule-map.mjs';

/**
 * @typedef {import('./rule-map.mjs').RuleEntry} RuleEntry
 * @typedef {Record<string, RuleEntry>} Rules
 * @typedef {Record<string, 'readonly' | 'writable' | 'off'>} Globals
 * @typedef {{ files: string[], excludeFiles?: string[], rules?: Rules, globals?: Globals, plugins?: string[], jsPlugins?: JsPlugin[] }} Override
 * @typedef {{ name: string, specifier: string }} JsPlugin
 * @typedef {{
 *   plugins: string[],
 *   jsPlugins: JsPlugin[],
 *   categories: Record<string, 'off'>,
 *   globals: Globals,
 *   settings: Record<string, unknown>,
 *   rules: Rules,
 *   overrides: Override[],
 *   ignorePatterns: string[],
 *   options: { typeAware?: boolean },
 * }} OxlintConfig
 */

/**
 * @param {string} baseDirectory
 * @returns {string | undefined}
 */
function findReactVersion(baseDirectory) {
  try {
    const require = createRequire(path.join(baseDirectory, 'package.json'));
    return JSON.parse(fs.readFileSync(require.resolve('react/package.json'), 'utf8')).version;
  } catch {
    return undefined;
  }
}

/**
 * @param {string} baseDirectory
 * @returns {boolean}
 */
function hasTypeAwareBackend(baseDirectory) {
  try {
    createRequire(path.join(baseDirectory, 'package.json')).resolve('oxlint-tsgolint/package.json');
    return true;
  } catch {
    return false;
  }
}

/**
 * Adds what depends on the project rather than on the ESLint config: the React version, which
 * oxlint can't detect, and type-aware linting when `oxlint-tsgolint` is installed and a rule
 * needs it.
 * @template {Partial<OxlintConfig>} T
 * @param {T} config - A whole config, or a preset that adds to one.
 * @param {string} baseDirectory
 * @returns {T}
 */
export function finalizeConfig(config, baseDirectory) {
  /** @type {any} */
  const { version, ...reactSettings } = config.settings?.react ?? {};
  const reactVersion = version && version !== 'detect' ? version : findReactVersion(baseDirectory);
  const needsTypeAware = [
    config.rules ?? {},
    ...(config.overrides ?? []).map(({ rules }) => rules ?? {}),
  ].some((rules) =>
    Object.entries(rules).some(([key, entry]) => isEnabled(entry) && isTypeAware(key)),
  );
  const typeAware = needsTypeAware && hasTypeAwareBackend(baseDirectory);
  if (needsTypeAware && !typeAware) {
    console.warn(
      '@piplup/code-infra: some rules need type information. Install `oxlint-tsgolint` to run them.',
    );
  }
  return {
    ...config,
    ...(config.options || typeAware
      ? { options: { ...config.options, ...(typeAware ? { typeAware: true } : {}) } }
      : {}),
    ...(config.settings
      ? {
          settings: {
            ...config.settings,
            // Only where the config has React settings, so a preset that adds rules for some
            // files doesn't repeat them.
            ...(config.settings.react
              ? { react: { ...reactSettings, ...(reactVersion ? { version: reactVersion } : {}) } }
              : {}),
          },
        }
      : {}),
  };
}
