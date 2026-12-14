import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import { TYPESCRIPT_RESOLVER } from '../eslint/import-resolver.mjs';

import { finalizeConfig } from './finalize-config.mjs';

/**
 * @typedef {Partial<import('./finalize-config.mjs').OxlintConfig>} Preset
 */

/**
 * Gives the TypeScript import resolver by its path, as the ESLint config does, so
 * eslint-plugin-import finds it wherever it's installed.
 * @param {Record<string, unknown>} settings
 * @returns {Record<string, unknown>}
 */
function resolverByPath(settings) {
  const resolvers = /** @type {Record<string, unknown> | undefined} */ (
    settings['import/resolver']
  );
  if (!resolvers || !Object.hasOwn(resolvers, 'typescript')) {
    return settings;
  }
  const { typescript, ...others } = resolvers;
  return { ...settings, 'import/resolver': { ...others, [TYPESCRIPT_RESOLVER]: typescript } };
}

/**
 * Reads a preset from ./presets, written by `pnpm oxlint:presets`, and adds what depends on the
 * project in the current directory: the React version and type-aware linting.
 * @param {string} file
 * @returns {Preset}
 */
function loadPreset(file) {
  /** @type {Preset} */
  const preset = JSON.parse(
    fs.readFileSync(fileURLToPath(new URL(`./presets/${file}`, import.meta.url)), 'utf8'),
  );
  return finalizeConfig(
    {
      ...preset,
      ...(preset.settings ? { settings: resolverByPath(preset.settings) } : {}),
      ...(preset.jsPlugins
        ? {
            jsPlugins: preset.jsPlugins.map(({ name, specifier }) => ({
              name,
              specifier: fileURLToPath(new URL(specifier, import.meta.url)).replaceAll('\\', '/'),
            })),
          }
        : {}),
    },
    process.cwd(),
  );
}

/** @type {Record<string, Preset>} */
const loaded = {};

/**
 * @param {string} name
 * @param {string} file
 * @returns {Preset}
 */
function preset(name, file) {
  loaded[name] ??= loadPreset(file);
  return loaded[name];
}

/**
 * oxlint configs for `combine()` in `oxlint.config.ts`, with the rules of the ESLint configs of
 * the same names. `recommended` is a whole config; the others add to it, so list them after it.
 * Each is read when first used.
 */
export const presets = {
  /**
   * The rules of `configs.docs` from `@piplup/code-infra/eslint/docs`, for a Next.js app in
   * `docs`. Its type-aware rule runs when `oxlint-tsgolint` is installed.
   */
  get docs() {
    return preset('docs', 'docs.json');
  },
  /**
   * For a Node.js project, as `configs.node` changes `recommended`: no browser compatibility, React
   * or accessibility rules, no browser globals, and import order and extensions left to the
   * project. The sorting rules stay.
   */
  get node() {
    return preset('node', 'node.json');
  },
  /** React Compiler's rule, as `configs.reactCompiler` adds it. */
  get reactCompiler() {
    return preset('reactCompiler', 'react-compiler.json');
  },
  /** Every JavaScript and TypeScript rule of the ESLint `configs.recommended`. */
  get recommended() {
    return preset('recommended', 'recommended.json');
  },
  /** The rules of `configs.spec`, for `*.spec.*` files. */
  get spec() {
    return preset('spec', 'spec.json');
  },
  /** The rules of `configs.test`, for `*.test.*` files. */
  get test() {
    return preset('test', 'test.json');
  },
};
