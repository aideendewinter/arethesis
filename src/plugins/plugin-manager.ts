/**
 * PluginManager: registers plugins and runs their lifecycle hooks.
 *
 * @module plugins/plugin-manager
 */

import type { ArethesisPlugin, PluginOptions, PluginRef, PluginRegistrationOptions } from './types';
import type { Arethesis } from '../core/arethesis';
import type { ArethesisConfig } from '../core/types';
import { mixinRegistry } from '../mixins/registry';
import { Component } from '../components/component';

/**
 * A registered plugin, whatever its options type. `install` is declared as a
 * method, so `ArethesisPlugin<O>` is assignable to this for every `O`.
 */
type StoredPlugin = ArethesisPlugin<never>;

const builtIns = new Map<string, () => StoredPlugin>();

/** Make a plugin loadable by name (`plugins: ['my-plugin']`). */
export function registerBuiltInPlugin<O = PluginOptions>(name: string, factory: () => ArethesisPlugin<O>): void {
  builtIns.set(name, factory);
}

/**
 * Registers plugins and runs their lifecycle hooks. Each app has one, as
 * `app.plugins`; you normally go through `app.use()` and `init({ plugins })`.
 */
export class PluginManager {
  private plugins = new Map<string, StoredPlugin>();
  private pending: Promise<void>[] = [];
  private initialized = false;

  /** @param app - The app passed to the plugins' hooks. */
  constructor(private app: Arethesis) {}

  /** Resolve a reference to a plugin object and its options. */
  resolve<O = PluginOptions>(ref: PluginRef<O>, options?: O): {
    /** The plugin object (a name is turned into one by its factory). */
    plugin: ArethesisPlugin<O>;
    /** The options for its `install` hook: `ref.options` when given, otherwise `options`. */
    options: O | undefined;
  } {
    if (typeof ref === 'string') {
      const factory = builtIns.get(ref);
      if (!factory) {
        const known = [...builtIns.keys()];
        throw new Error(known.length
          ? `Unknown plugin "${ref}". Registered plugins: ${known.join(', ')}`
          : `Unknown plugin "${ref}". No plugins are registered by name: import 'arethesis' (which registers the built-ins), or pass the plugin itself, e.g. app.use(richTextPlugin()) from 'arethesis/plugins/rich-text'.`);
      }
      // A plugin loaded by name takes whatever options its factory's plugin declares.
      return { plugin: factory() as ArethesisPlugin<O>, options };
    }
    if ('plugin' in ref) {
      return this.resolve(ref.plugin, ref.options ?? options);
    }
    return { plugin: ref, options };
  }

  /** Register a plugin. Mixins and validators are available immediately. */
  use<O = PluginOptions>(ref: PluginRef<O> | PluginRef, options?: O, registration: PluginRegistrationOptions = {}): void {
    const { plugin, options: opts } = this.resolve(ref as PluginRef<O>, options);
    const replaced = this.plugins.get(plugin.name);
    if (replaced && !registration.override) {
      console.warn(`Plugin "${plugin.name}" is already registered`);
      return;
    }
    // An overridden plugin is torn down like on app.destroy(), so it can clean up.
    if (replaced && replaced !== plugin) replaced.destroy?.(this.app);
    this.plugins.set(plugin.name, plugin);

    for (const [name, def] of Object.entries(plugin.mixins ?? {})) {
      if (mixinRegistry.has(name) && !registration.override) {
        console.warn(`Mixin "${name}" from plugin "${plugin.name}" is already registered; keeping the existing one`);
        continue;
      }
      mixinRegistry.register(name, def);
    }
    const engine = this.app.validation;
    for (const [name, def] of Object.entries(plugin.validators ?? {})) {
      if (engine.hasValidator(name) && !registration.override) {
        console.warn(`Validator "${name}" from plugin "${plugin.name}" is already registered; keeping the existing one`);
        continue;
      }
      if (typeof def === 'function') engine.registerValidator(name, def);
      else engine.registerValidator(name, def.fn, { message: def.message });
    }
    plugin.extendComponent?.(Component);

    // Options are optional: install gets `undefined` when none were given.
    const install = plugin.install?.(this.app, opts as O);
    if (install instanceof Promise) this.pending.push(install.catch(err => console.error(`Plugin "${plugin.name}" install failed:`, err)));
    if (this.initialized && plugin.afterInit) {
      this.pending.push(Promise.resolve(plugin.afterInit(this.app)).catch(err => console.error(`Plugin "${plugin.name}" afterInit failed:`, err)));
    }
  }

  /** Run `beforeInit` hooks in registration order, threading the config through. */
  async beforeInit(config: ArethesisConfig): Promise<ArethesisConfig> {
    await this.settle();
    let current = config;
    for (const plugin of this.plugins.values()) {
      if (plugin.beforeInit) current = (await plugin.beforeInit(current, this.app)) ?? current;
    }
    return current;
  }

  /** Wait for async `install` hooks, then run every `afterInit` hook in registration order. Plugins added later get theirs right away. */
  async afterInit(): Promise<void> {
    await this.settle();
    this.initialized = true;
    for (const plugin of this.plugins.values()) await plugin.afterInit?.(this.app);
  }

  /** Wait for async `install` hooks. */
  async settle(): Promise<void> {
    while (this.pending.length) await Promise.all(this.pending.splice(0));
  }

  /** The registered plugin with this name. `O` is its options type, if you know it. */
  get<O = PluginOptions>(name: string): ArethesisPlugin<O> | undefined {
    return this.plugins.get(name) as ArethesisPlugin<O> | undefined;
  }

  /** True if a plugin with this name is registered. */
  has(name: string): boolean {
    return this.plugins.has(name);
  }

  /** The names of the registered plugins, in registration order. */
  names(): string[] {
    return Array.from(this.plugins.keys());
  }

  /** Run every plugin's `destroy` hook (called by `app.destroy()`). */
  destroy(): void {
    for (const plugin of this.plugins.values()) plugin.destroy?.(this.app);
  }
}
