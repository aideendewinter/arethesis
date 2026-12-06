/**
 * Plugin types.
 *
 * @module plugins/types
 */

import type { MixinDefinition, MixinFunction } from '../mixins/types';
import type { ValidatorFn } from '../binding/types';
import type { Arethesis } from '../core/arethesis';
import type { ArethesisConfig } from '../core/types';
import type { Component } from '../components/component';

/** A validator with its default message, as a plugin provides it. */
export interface ValidatorDefinition {
  /** The check: returns `true`, `false`, a message or `{ valid, message }`, sync or async. */
  fn: ValidatorFn;
  /** Default message (supports `{param}` placeholders). */
  message?: string;
}

/**
 * Options a plugin can take: an object whose shape the plugin defines, or
 * `undefined` when it takes none. The default for plugin references that
 * don't name their options type.
 */
export type PluginOptions = object | undefined;

/**
 * A plugin bundles mixins, validators and lifecycle hooks. `Options` is the
 * type of the options its `install` hook receives (`undefined` when it
 * takes none).
 *
 * @example
 * ```ts
 * const companyEmail: ArethesisPlugin = {
 *   name: 'company-email',
 *   validators: {
 *     companyEmail: { fn: v => !v || String(v).endsWith('@example.org'), message: 'Use your company address' },
 *   },
 * };
 * app.use(companyEmail);
 * ```
 */
export interface ArethesisPlugin<Options = undefined> {
  /** Unique name. A second plugin with the same name is ignored unless registered with `override`. */
  name: string;
  /** The plugin's version, for your own reference. */
  version?: string;
  /** Mixins to register by name (for `data-mixin` and `applyMixin`). Existing names are kept unless `override`. */
  mixins?: Record<string, MixinDefinition | MixinFunction>;
  /** Validators to register by name (for validation rules). Existing names are kept unless `override`. */
  validators?: Record<string, ValidatorDefinition | ValidatorFn>;
  /** Runs when the plugin is registered, with the options it was registered with (`undefined` if none were given). */
  install?(app: Arethesis, options: Options): void | Promise<void>;
  /** Runs at the start of `init()`; may return an updated config. */
  beforeInit?(config: ArethesisConfig, app: Arethesis): ArethesisConfig | void | Promise<ArethesisConfig | void>;
  /** Runs at the end of `init()` (or right away for plugins added later). */
  afterInit?(app: Arethesis): void | Promise<void>;
  /** Add behavior to every component, e.g. by patching `Component.prototype`. */
  extendComponent?(base: typeof Component): void;
  /** Runs on `app.destroy()`, or when another plugin replaces this one with `override`. */
  destroy?(app: Arethesis): void;
}

/**
 * A plugin object, the name of a built-in plugin, or either with options.
 * `O` is the plugin's options type.
 */
export type PluginRef<O = PluginOptions> =
  | ArethesisPlugin<O>
  | string
  | {
      /** The plugin, or the name of one registered with `registerBuiltInPlugin`. */
      plugin: ArethesisPlugin<O> | string;
      /** Passed to the plugin's `install` hook. */
      options?: O;
    };

/** How `app.use()` registers a plugin. */
export interface PluginRegistrationOptions {
  /** Replace a plugin (and its mixins/validators) that is already registered. The replaced plugin's `destroy` hook runs first. */
  override?: boolean;
}
