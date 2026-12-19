# Arethesis documentation

Arethesis gives server-rendered pages a normalized data store, config-driven APIs, live updates, collaborative editing and accessible UI behaviors. It's built on plain HTML and Light DOM custom elements, and has no runtime dependencies.

```bash
npm install arethesis
```

## Start here

- [Getting started](getting-started.md): your first app, component and list, in a few minutes.
- [Installation](installation.md): npm, pnpm, yarn, bun and Deno on Windows, macOS and Linux, TypeScript and decorators, bundlers, and loading from a CDN without a build.
- [Core concepts](concepts.md): the store, list views and components, and how they fit together.

## Guides

Each guide explains one area with examples and ends with a complete API reference for it.

| Guide | What it covers |
| --- | --- |
| [Configuration](configuration.md) | `getArethesis()`, the `Arethesis` app object, every `init()` option, types and endpoints |
| [Data](data.md) | The normalized `ObjectStore`, list views, optimistic updates and IndexedDB persistence |
| [HTTP and authentication](http.md) | Endpoints, response mapping, pagination, retries, cache modes, batching and the JWT lifecycle |
| [Components](components.md) | The `Component` base class, templates, islands and hydration, form-associated components |
| [Binding and validation](binding.md) | `data-bind`, display types, two-way inputs, validators and the error summary |
| [Real-time](realtime.md) | Server-Sent Events, WebSockets and Azure Web PubSub |
| [Collaboration](collaboration.md) | Operational transformation, collaborative text, presence, cursors, undo and anchored comments |
| [Mixins](mixins.md) | Accessible behaviors for any element: sortable, tooltip, context menu, grid navigation and more |
| [Text, settings and keyboard](text-and-input.md) | Safe HTML templates, saved preferences, highlights, text ranges, shortcuts and layers |
| [Utilities](utilities.md) | Sanitizing, polling, text diffs, storage, fuzzy search, dates, paths and the event emitter |
| [Plugins](plugins.md) | Writing plugins, and the date, async validation and rich-text plugins |
| [Security](security.md) | What Arethesis protects against, and what's left to you |

## Component kit

Ready-made, accessible elements built on the framework, with a theme for light, dark and high contrast. Start with the [overview](component-kit.md) and [theming](kit/theming.md), then:

| Data | Interface |
| --- | --- |
| [Data table](kit/data-table.md) | [Combobox](kit/combobox.md) |
| [Sheet](kit/sheet.md) | [Tabs](kit/tabs.md) |
| [Chart](kit/chart.md) | [Dialog](kit/dialog.md) |
| [List](kit/list.md) | [Toast](kit/toast.md) |
| [Form](kit/form.md) | [Tree](kit/tree.md) |
| [Flex view](kit/flex-view.md) | [Calendar](kit/calendar.md) |
| [Kanban](kit/kanban.md) | [Presence](kit/presence.md) |
| [Markdown editor](kit/markdown-editor.md) | [Command palette](kit/command-palette.md) |
| [Diff](kit/diff.md) | [Pagination](kit/pagination.md) |
| | [Countdown](kit/countdown.md) |

## Reference

- The [API reference](api/) is generated from the source with TypeDoc. It lists every exported class, function and type, by entry point.
- The [changelog](../CHANGELOG.md) lists what changed in each release.
- The [live examples](https://aideendewinter.github.io/arethesis/) show the framework in ten small apps. Their source is in [`examples/`](../examples/).

Search all of these pages with **Ctrl+K** (**⌘K** on a Mac).
