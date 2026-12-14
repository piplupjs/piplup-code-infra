/**
 * Where oxlint runs each ESLint rule: as one of its built-in rules, or through `jsPlugins`, the
 * ESLint plugin's rule. The presets, `rules` and `createOxlintConfig` name rules by this map. It
 * doesn't load ESLint.
 */
import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * @typedef {Severity | [Severity, ...unknown[]]} RuleEntry - A rule's setting, as ESLint takes it.
 * @typedef {0 | 1 | 2 | 'off' | 'warn' | 'error'} Severity
 */

/** @type {{ version: string, rules: Record<string, string[]>, typeAware: string[] }} */
const builtin = JSON.parse(
  fs.readFileSync(fileURLToPath(new URL('./builtin-rules.json', import.meta.url)), 'utf8'),
);
const builtinRules = new Set(
  Object.entries(builtin.rules).flatMap(([scope, names]) =>
    names.map((name) => `${scope}/${name}`),
  ),
);
const typeAwareRules = new Set(builtin.typeAware);

/**
 * The oxlint plugins that may implement an ESLint plugin's rules, keyed by the ESLint rule prefix.
 * @type {Record<string, string[]>}
 */
const BUILTIN_SCOPES = {
  '': ['eslint'],
  '@next/next': ['nextjs'],
  '@typescript-eslint': ['typescript', 'eslint'],
  import: ['import'],
  jsdoc: ['jsdoc'],
  'jsx-a11y': ['jsx_a11y'],
  n: ['node'],
  promise: ['promise'],
  react: ['react'],
  'react-hooks': ['react'],
  unicorn: ['unicorn'],
  vitest: ['vitest', 'jest'],
};

/**
 * How an oxlint plugin's rules are named in the config, and its name in `plugins`.
 * @type {Record<string, { prefix: string, plugin?: string }>}
 */
const SCOPE_NAMES = {
  eslint: { prefix: '' },
  import: { plugin: 'import', prefix: 'import/' },
  jest: { plugin: 'jest', prefix: 'jest/' },
  jsdoc: { plugin: 'jsdoc', prefix: 'jsdoc/' },
  jsx_a11y: { plugin: 'jsx-a11y', prefix: 'jsx-a11y/' },
  nextjs: { plugin: 'nextjs', prefix: 'nextjs/' },
  node: { plugin: 'node', prefix: 'node/' },
  promise: { plugin: 'promise', prefix: 'promise/' },
  react: { plugin: 'react', prefix: 'react/' },
  typescript: { plugin: 'typescript', prefix: 'typescript/' },
  unicorn: { plugin: 'unicorn', prefix: 'unicorn/' },
  vitest: { plugin: 'vitest', prefix: 'vitest/' },
};

/**
 * @param {string} relativePath
 * @returns {string}
 */
function modulePath(relativePath) {
  return fileURLToPath(new URL(relativePath, import.meta.url)).replaceAll('\\', '/');
}

/**
 * The ESLint plugins oxlint loads through `jsPlugins` for the rules it doesn't implement, keyed by
 * the ESLint rule prefix. They're the plugin modules the ESLint configs use (../lint/plugins). Where
 * oxlint has a built-in plugin of the same name, the plugin runs under a `-js` name, through an
 * entry module in ./plugins that makes it honor `eslint-disable` comments using the ESLint name.
 * @type {Record<string, { name: string, specifier: string }>}
 */
export const JS_PLUGINS = {
  '': { name: 'eslint-js', specifier: modulePath('./plugins/eslint-core.mjs') },
  '@next/next': { name: 'next-js', specifier: modulePath('./plugins/next.mjs') },
  '@typescript-eslint': {
    name: 'typescript-js',
    specifier: modulePath('./plugins/typescript-eslint.mjs'),
  },
  compat: { name: 'compat', specifier: modulePath('../lint/plugins/compat.mjs') },
  import: { name: 'import-js', specifier: modulePath('./plugins/import.mjs') },
  'jsx-a11y': { name: 'jsx-a11y-js', specifier: modulePath('./plugins/jsx-a11y.mjs') },
  n: { name: 'node-js', specifier: modulePath('./plugins/n.mjs') },
  perfectionist: {
    name: 'perfectionist',
    specifier: modulePath('../lint/plugins/perfectionist.mjs'),
  },
  piplup: { name: 'piplup', specifier: modulePath('../eslint/piplup/index.mjs') },
  react: { name: 'react-js', specifier: modulePath('./plugins/react.mjs') },
  'react-compiler': {
    name: 'react-compiler',
    specifier: modulePath('../lint/plugins/react-compiler.mjs'),
  },
  'react-hooks': { name: 'react-hooks-js', specifier: modulePath('./plugins/react-hooks.mjs') },
  'testing-library': {
    name: 'testing-library',
    specifier: modulePath('../lint/plugins/testing-library.mjs'),
  },
  vitest: { name: 'vitest-js', specifier: modulePath('./plugins/vitest.mjs') },
};

/**
 * Rules oxlint implements, but differently enough from the ESLint plugin that the plugin runs
 * instead. oxlint reserves the names of its built-in plugins, so these run under the `-js` name,
 * and `eslint-disable` comments that name the ESLint rule don't apply to them. Keep this list
 * to rules that are rarely disabled.
 */
const PREFER_JS_PLUGIN = new Set([
  // oxlint's version doesn't report a namespace import used only as a type.
  '@typescript-eslint/consistent-type-imports',
  // oxlint's version skips array values, e.g. `role={['admin']}` on a component.
  'jsx-a11y/aria-role',
  // oxlint's version reports the `else` keyword's line instead of the `else` block's.
  'no-else-return',
]);

/** oxlint rules that take no options where the ESLint rule's options are only its defaults. */
export const DROP_OPTIONS = new Set(['vitest/no-conditional-expect', 'vitest/no-focused-tests']);

/**
 * @param {string} rule
 * @returns {[prefix: string, name: string]}
 */
function splitRule(rule) {
  const slash = rule.lastIndexOf('/');
  return slash < 0 ? ['', rule] : [rule.slice(0, slash), rule.slice(slash + 1)];
}

/**
 * @param {RuleEntry} entry
 * @returns {boolean}
 */
export function isEnabled(entry) {
  const severity = Array.isArray(entry) ? entry[0] : entry;
  return severity !== 0 && severity !== 'off';
}

/**
 * Where oxlint runs an ESLint rule: a built-in rule, or the ESLint plugin's rule loaded through
 * `jsPlugins`.
 * @param {string} rule
 * @returns {{ key: string, plugin?: string, jsPlugin?: string, typeAware?: boolean }}
 */
export function routeRule(rule) {
  const [prefix, name] = splitRule(rule);
  if (!PREFER_JS_PLUGIN.has(rule)) {
    for (const scope of BUILTIN_SCOPES[prefix] ?? []) {
      if (builtinRules.has(`${scope}/${name}`)) {
        const { plugin, prefix: keyPrefix } = SCOPE_NAMES[scope];
        return {
          key: `${keyPrefix}${name}`,
          plugin,
          typeAware: typeAwareRules.has(`${scope}/${name}`),
        };
      }
    }
  }
  const jsPlugin = JS_PLUGINS[prefix]?.name;
  if (!jsPlugin) {
    throw new Error(
      `@piplup/code-infra: no oxlint equivalent for the ESLint rule "${rule}". ` +
        `Add its plugin to JS_PLUGINS in src/oxlint/rule-map.mjs.`,
    );
  }
  return { jsPlugin, key: `${jsPlugin}/${name}` };
}

/**
 * @param {string} key - An oxlint rule name, like `typescript/no-deprecated`.
 * @returns {boolean} Whether the rule needs type information.
 */
export function isTypeAware(key) {
  for (const [scope, { prefix }] of Object.entries(SCOPE_NAMES)) {
    if (prefix ? key.startsWith(prefix) : !key.includes('/')) {
      if (typeAwareRules.has(`${scope}/${key.slice(prefix.length)}`)) {
        return true;
      }
    }
  }
  return false;
}
