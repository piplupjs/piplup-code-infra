import { defineConfig } from 'eslint/config';
import globals from 'globals';

/**
 * The plugins of `recommended` that check browser and React code: a Node.js project has neither.
 */
const BROWSER_PLUGINS = ['compat', 'jsx-a11y', 'react', 'react-hooks'];

/**
 * Rules a Node.js project sets for itself, since `recommended`'s choice fits a bundled app: the
 * order of imports, and whether a relative import names its file's extension, which Node.js
 * requires for ES modules.
 */
const PROJECT_RULES = ['import/extensions', 'import/order'];

/**
 * Browser globals that Node.js doesn't have, turned off so that `no-undef` reports them.
 */
const browserOnlyGlobals = Object.fromEntries(
  Object.keys(globals.browser)
    .filter((name) => !Object.hasOwn(globals.node, name) && !Object.hasOwn(globals.es2020, name))
    .map((name) => [name, /** @type {const} */ ('off')]),
);

/**
 * For a Node.js project, after `recommended`: turns off the browser compatibility, React and
 * accessibility rules, and the rules in `PROJECT_RULES`, and removes the browser globals.
 * Everything else stays, the sorting rules of `perfectionist` included. Not part of `recommended`.
 * @param {import('eslint').Linter.Config[]} recommended - `recommended`'s configs, whose browser
 *   and React rules it turns off.
 * @returns {import('eslint').Linter.Config[]}
 */
export function createNodeConfig(recommended) {
  /** @type {import('eslint').Linter.RulesRecord} */
  const rules = {};
  for (const config of recommended) {
    for (const rule of Object.keys(config.rules ?? {})) {
      const slash = rule.lastIndexOf('/');
      if (slash > 0 && BROWSER_PLUGINS.includes(rule.slice(0, slash))) {
        rules[rule] = 'off';
      }
    }
  }
  for (const rule of PROJECT_RULES) {
    rules[rule] = 'off';
  }
  return defineConfig({
    languageOptions: { globals: browserOnlyGlobals },
    name: 'piplup/node',
    rules,
  });
}
