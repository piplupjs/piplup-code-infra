import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

import { configs as docsConfigs } from '../eslint/docs.mjs';
import { EXTENSION_TEST_FILE, EXTENSION_TS } from '../eslint/extensions.mjs';
import { TYPESCRIPT_RESOLVER } from '../eslint/import-resolver.mjs';
import { configs } from '../eslint/index.mjs';

import { translateConfig } from './create-config.mjs';

/**
 * @typedef {import('./finalize-config.mjs').OxlintConfig} OxlintConfig
 * @typedef {Partial<OxlintConfig>} Preset
 */

const OXLINT_DIRECTORY = fileURLToPath(new URL('.', import.meta.url));

/**
 * The ESLint configs the presets reproduce. Each preset after `recommended` holds what its config
 * adds to `recommended`, scoped to the files it's meant for.
 * @type {Record<string, Parameters<typeof translateConfig>[0][]>}
 */
export const PRESET_SOURCES = {
  docs: [{ extends: [docsConfigs.docs], files: [`docs/**/*${EXTENSION_TS}`] }],
  node: configs.node,
  reactCompiler: configs.reactCompiler,
  recommended: [],
  spec: configs.spec,
  test: [{ extends: [configs.test], files: [`**/*${EXTENSION_TEST_FILE}`] }],
};

/** The file each preset is written to, in ./presets. */
export const PRESET_FILES = {
  docs: 'docs.json',
  node: 'node.json',
  reactCompiler: 'react-compiler.json',
  recommended: 'recommended.json',
  spec: 'spec.json',
  test: 'test.json',
};

/**
 * @param {unknown} a
 * @param {unknown} b
 */
function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The values to set on `base` to get `next`, with `off` for the keys `next` lacks.
 * @template T
 * @param {Record<string, T>} base
 * @param {Record<string, T>} next
 * @param {T} off
 * @returns {Record<string, T>}
 */
function changes(base, next, off) {
  /** @type {Record<string, T>} */
  const out = {};
  for (const [key, value] of Object.entries(next)) {
    if (!same(base[key], value)) {
      out[key] = value;
    }
  }
  for (const key of Object.keys(base)) {
    if (!Object.hasOwn(next, key)) {
      out[key] = off;
    }
  }
  return out;
}

/**
 * Overrides of `base` that `full` changes or drops, set right: one override for the same files
 * after them, with each of their rules as `full` has it for those files. oxlint can only add
 * overrides through `extends`, but a later one wins. `full` drops an override of `base` when its
 * own top-level rules make it redundant, for example when it turns off a rule `base` sets only
 * for some files.
 * @param {OxlintConfig} base
 * @param {OxlintConfig} full
 * @returns {{ fixes: OxlintConfig['overrides'], added: OxlintConfig['overrides'] }}
 */
function overrideChanges(base, full) {
  /** @param {OxlintConfig['overrides'][number]} override */
  const target = (override) => JSON.stringify([override.files, override.excludeFiles ?? []]);
  const fullByTarget = new Map(full.overrides.map((override) => [target(override), override]));
  const baseTargets = new Set(base.overrides.map(target));
  /** @type {OxlintConfig['overrides']} */
  const fixes = [];
  for (const override of base.overrides) {
    const now = fullByTarget.get(target(override));
    if (now && same(now, override)) {
      continue;
    }
    /** @type {Record<string, import('eslint').Linter.RuleEntry>} */
    const rules = {};
    const names = new Set([...Object.keys(override.rules ?? {}), ...Object.keys(now?.rules ?? {})]);
    for (const rule of names) {
      const value = now?.rules?.[rule] ?? full.rules[rule] ?? 'off';
      if (!same(value, override.rules?.[rule] ?? base.rules[rule])) {
        rules[rule] = value;
      }
    }
    /** @type {OxlintConfig['globals']} */
    const globals = {};
    const globalNames = new Set([
      ...Object.keys(override.globals ?? {}),
      ...Object.keys(now?.globals ?? {}),
    ]);
    for (const global of globalNames) {
      const value = now?.globals?.[global] ?? full.globals[global] ?? 'off';
      if (value !== (override.globals?.[global] ?? base.globals[global])) {
        globals[global] = value;
      }
    }
    if (Object.keys(rules).length > 0 || Object.keys(globals).length > 0) {
      fixes.push({
        files: override.files,
        ...(override.excludeFiles ? { excludeFiles: override.excludeFiles } : {}),
        ...(Object.keys(globals).length > 0 ? { globals } : {}),
        ...(Object.keys(rules).length > 0 ? { rules } : {}),
      });
    }
  }
  const added = full.overrides.filter((override) => !baseTargets.has(target(override)));
  return { added, fixes };
}

/**
 * What `full` adds to `base`, as a config that `extends` can put after `base`. oxlint merges the
 * top-level fields of extended configs, later ones winning, and applies all their overrides in
 * order, so the preset keeps `base`'s overrides: it sets right the ones `full` changes, then adds
 * its own.
 * @param {OxlintConfig} base
 * @param {OxlintConfig} full
 * @returns {Preset}
 */
function presetOf(base, full) {
  const { added, fixes } = overrideChanges(base, full);
  const rules = changes(
    base.rules,
    full.rules,
    /** @type {import('eslint').Linter.RuleEntry} */ ('off'),
  );
  const globals = changes(
    base.globals,
    full.globals,
    /** @type {OxlintConfig['globals'][string]} */ ('off'),
  );
  const settings = changes(base.settings, full.settings, /** @type {unknown} */ (undefined));
  const basePluginNames = new Set(base.jsPlugins.map((plugin) => plugin.name));
  const plugins = full.plugins.filter((plugin) => !base.plugins.includes(plugin));
  const jsPlugins = full.jsPlugins.filter((plugin) => !basePluginNames.has(plugin.name));
  const overrides = [...fixes, ...added];
  return {
    ...(plugins.length > 0 ? { plugins } : {}),
    ...(jsPlugins.length > 0 ? { jsPlugins } : {}),
    ...(Object.keys(settings).length > 0 ? { settings } : {}),
    ...(Object.keys(globals).length > 0 ? { globals } : {}),
    ...(Object.keys(rules).length > 0 ? { rules } : {}),
    ...(overrides.length > 0 ? { overrides } : {}),
  };
}

/**
 * Moves the top-level globals into an override for every file. oxlint's `extends` drops the
 * top-level globals of the configs it extends, but applies their overrides.
 * @param {Preset} preset
 * @returns {Preset}
 */
function globalsInOverride(preset) {
  const { globals, ...rest } = preset;
  if (!globals || Object.keys(globals).length === 0) {
    return rest;
  }
  return { ...rest, overrides: [{ files: ['**/*'], globals }, ...(rest.overrides ?? [])] };
}

/**
 * Points the `jsPlugins` at modules relative to src/oxlint, so the presets don't depend on where
 * the package is installed. `loadPreset` resolves them again.
 * @param {Preset} preset
 * @returns {Preset}
 */
function relativeSpecifiers(preset) {
  if (!preset.jsPlugins) {
    return preset;
  }
  return {
    ...preset,
    jsPlugins: preset.jsPlugins.map(({ name, specifier }) => {
      const relative = path.relative(OXLINT_DIRECTORY, specifier).replaceAll('\\', '/');
      return { name, specifier: relative.startsWith('.') ? relative : `./${relative}` };
    }),
  };
}

/**
 * Builds the oxlint presets from the ESLint configs. They hold nothing that depends on the
 * project; `loadPreset` adds that.
 * @returns {Promise<Record<string, Preset>>}
 */
/**
 * Names the TypeScript import resolver instead of giving the path it has on this machine.
 * `presets.mjs` puts back the path it has where the presets are used.
 * @param {Preset} preset
 * @returns {Preset}
 */
function resolverByName(preset) {
  const resolvers = /** @type {Record<string, unknown> | undefined} */ (
    preset.settings?.['import/resolver']
  );
  if (!resolvers || !Object.hasOwn(resolvers, TYPESCRIPT_RESOLVER)) {
    return preset;
  }
  return {
    ...preset,
    settings: {
      ...preset.settings,
      'import/resolver': Object.fromEntries(
        Object.entries(resolvers).map(([name, options]) => [
          name === TYPESCRIPT_RESOLVER ? 'typescript' : name,
          options,
        ]),
      ),
    },
  };
}

export async function buildPresets() {
  const baseDirectory = path.resolve(OXLINT_DIRECTORY, '../..');
  /** @param {Parameters<typeof translateConfig>[0][]} extra */
  const translate = (extra) =>
    translateConfig([configs.recommended, ...extra], { baseDirectory, scanFiles: false });
  const base = await translate([]);
  /** @type {Record<string, Preset>} */
  const presets = {};
  for (const [name, source] of Object.entries(PRESET_SOURCES)) {
    presets[name] =
      name === 'recommended'
        ? base
        : // eslint-disable-next-line no-await-in-loop -- one ESLint instance at a time
          presetOf(base, await translate(source));
  }
  return Object.fromEntries(
    Object.entries(presets).map(([name, preset]) => [
      name,
      resolverByName(relativeSpecifiers(globalsInOverride(preset))),
    ]),
  );
}
