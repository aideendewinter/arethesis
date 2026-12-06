# Installation

Arethesis is one npm package, `arethesis`, with no runtime dependencies. It ships as ES modules with TypeScript types. You can install it with any package manager on Windows, macOS or Linux, or load it from a CDN without installing anything.

## Requirements

| What | Version |
| --- | --- |
| Browsers | The last two versions of Chrome, Edge, Firefox and Safari |
| Node.js (for your build tools) | 18 or later; the current LTS is a good choice |
| TypeScript (optional) | 5.0 or later |
| Bundler (optional) | Any that understands ES modules and the `exports` field: Vite, webpack 5, esbuild, Rollup, Parcel |

Arethesis runs in the browser. Node.js is only needed for your package manager and bundler. If you load it from a CDN you don't need Node at all.

## Install Node.js

Skip this if `node --version` already prints 18 or later.

### Windows

Use the installer from [nodejs.org](https://nodejs.org/), or install from a terminal with winget:

```powershell
winget install OpenJS.NodeJS.LTS
```

To switch between Node versions, use [fnm](https://github.com/Schniz/fnm) (`winget install Schniz.fnm`) or [nvm-windows](https://github.com/coreybutler/nvm-windows). Open a new terminal after installing so `node` and `npm` are on your `PATH`.

If PowerShell refuses to run `npm` with "running scripts is disabled on this system", allow signed scripts for your user once:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

**WSL:** inside the Windows Subsystem for Linux, follow the Linux steps. Keep your project in the Linux file system (`~/projects/…`), not under `/mnt/c/…`. Installs and file watching are much faster there.

### macOS

Use the installer from [nodejs.org](https://nodejs.org/), or Homebrew:

```bash
brew install node
```

To switch between versions, use [nvm](https://github.com/nvm-sh/nvm):

```bash
nvm install --lts
nvm use --lts
```

### Linux

Distribution packages are often older than Node 18, so a version manager is usually the easiest route:

```bash
# nvm: see https://github.com/nvm-sh/nvm for the current install command
nvm install --lts
```

Or use your distribution's packages if they are recent enough:

```bash
sudo apt install nodejs npm      # Debian, Ubuntu
sudo dnf install nodejs          # Fedora
sudo pacman -S nodejs npm        # Arch
```

[NodeSource](https://github.com/nodesource/distributions) publishes current versions for Debian, Ubuntu and RHEL-based distributions.

Don't use `sudo` for `npm install` in a project: it's only needed for system-wide packages, and Arethesis is a project dependency.

## Install the package

From your project's folder, with the package manager you use:

```bash
npm install arethesis
```

```bash
pnpm add arethesis
```

```bash
yarn add arethesis
```

```bash
bun add arethesis
```

```bash
deno add npm:arethesis
```

These commands are the same on every platform. Check what you got with `npm ls arethesis`.

There's nothing else to install: no peer dependencies, no polyfills and no CLI.

## Start a new project

If you're starting from scratch, [Vite](https://vite.dev/) is the quickest setup. It serves ES modules in development and bundles for production:

```bash
npm create vite@latest my-app -- --template vanilla-ts
cd my-app
npm install
npm install arethesis
npm run dev
```

Then replace `src/main.ts` with:

```ts
import { getArethesis } from 'arethesis';
import 'arethesis/components';
import 'arethesis/components/theme.css';

await getArethesis().init({ http: { baseUrl: '/api' } });
```

and you're ready for [Getting started](getting-started.md).

## Add it to an existing project

Arethesis works with any bundler that resolves the `exports` field in `package.json`. Import what you use:

```ts
import { getArethesis, Component, defineComponent } from 'arethesis';
import 'arethesis/components/data-table';
import 'arethesis/components/theme.css';
```

Importing the stylesheet from JavaScript works in Vite, Parcel and webpack (with `css-loader`). Otherwise link it from your HTML, or copy `node_modules/arethesis/dist/theme.css` into your static files.

See [Import only what you use](getting-started.md#import-only-what-you-use) for every entry point, from the whole framework (`arethesis`) down to single elements (`arethesis/components/chart`).

### TypeScript

The types are included. A `tsconfig.json` for a browser app looks like this:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "strict": true,
    "experimentalDecorators": true
  }
}
```

- `moduleResolution` must be `bundler`, `node16` or `nodenext`, so TypeScript reads the package's `exports` (with the old `node` setting, imports like `arethesis/components` don't resolve).
- `experimentalDecorators` is only needed for `@defineComponent`. See the next section.

### Decorators

`@defineComponent` works as a legacy (`experimentalDecorators`) or a standard decorator, as long as your compiler transforms decorators. How to turn that on:

| Tool | Setting |
| --- | --- |
| TypeScript (`tsc`) | `"experimentalDecorators": true` in `tsconfig.json`, or leave it off for standard decorators |
| Vite 8 and later | `oxc: { decorator: { legacy: true } }` in `vite.config.ts`, plus `experimentalDecorators` for type checking |
| Vite 7 and earlier, esbuild | Reads `experimentalDecorators` from `tsconfig.json` |
| webpack | `ts-loader` or `babel-loader` with `@babel/plugin-proposal-decorators` |

A Vite 8 config:

```ts
import { defineConfig } from 'vite';

export default defineConfig({
  oxc: { decorator: { legacy: true } },
});
```

You don't need decorators at all. Call `defineComponent` as a function instead, which also works in plain JavaScript:

```ts
class PersonCard extends Component {}
defineComponent({ tag: 'person-card', html: '<template id="main">…</template>' })(PersonCard);
```

## Use it without a bundler

The package includes minified bundles for `<script type="module">`, so a static page, a server-rendered app or a quick prototype can load Arethesis straight from a CDN. Pin the version in the URL:

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/arethesis@0.4.0/dist/theme.css">

<script type="importmap">
{
  "imports": {
    "arethesis": "https://cdn.jsdelivr.net/npm/arethesis@0.4.0/dist/cdn/arethesis.min.js",
    "arethesis/components": "https://cdn.jsdelivr.net/npm/arethesis@0.4.0/dist/cdn/components.min.js"
  }
}
</script>

<script type="module">
  import { getArethesis } from 'arethesis';
  import 'arethesis/components';

  await getArethesis().init({ http: { baseUrl: '/api' } });
</script>
```

- `arethesis.min.js` is the full framework with the defaults installed, the same as `import 'arethesis'`. `components.min.js` is every kit element.
- The two files share chunks, so load both from the **same version and the same place**. Mixing versions, or a CDN copy with a bundled copy, gives you two stores and two component registries.
- [unpkg](https://unpkg.com/) works the same way: `https://unpkg.com/arethesis@0.4.0/dist/cdn/arethesis.min.js`.
- To self-host, copy `node_modules/arethesis/dist/cdn/` (and `dist/theme.css`) to your static files and point the import map there.
- To avoid a flash of the wrong theme on load, add the boot script at the top of `<head>`: `https://cdn.jsdelivr.net/npm/arethesis@0.4.0/dist/theme-boot.js`. See [Theming](kit/theming.md).

## Testing

Arethesis needs a DOM, so run unit tests in a DOM environment. The framework's own tests use [Vitest](https://vitest.dev/) with [happy-dom](https://github.com/capricorn86/happy-dom), and [fake-indexeddb](https://github.com/dumbmatter/fakeIndexedDB) for persistence:

```bash
npm install -D vitest happy-dom fake-indexeddb
```

```ts
// vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { environment: 'happy-dom', setupFiles: ['fake-indexeddb/auto'] },
});
```

jsdom works too. For keyboard, focus and popover behavior, test in a real browser with Playwright or Vitest's browser mode.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `Cannot find module 'arethesis/components'` in TypeScript | Set `moduleResolution` to `bundler` (or `node16`/`nodenext`) |
| `customElements is not defined` or `document is not defined` | The code ran in Node (server rendering, a test without a DOM). Import components only in the browser, or use a DOM test environment |
| `Decorators are not valid here`, or a syntax error at `@defineComponent` | Turn on decorators for your compiler (see [Decorators](#decorators)), or call `defineComponent(...)(Class)` |
| `init()` throws about `sse`, `websocket` or `azurePubSub` | You imported `arethesis/core`. Add `import 'arethesis/realtime'` |
| Two components show different data for the same object | Two copies of Arethesis are loaded. Run `npm ls arethesis` and dedupe, and don't mix the CDN bundle with a bundled copy |
| `Invalid custom element name` | Tags need lowercase letters and a hyphen, such as `person-card` |
| PowerShell: "running scripts is disabled" | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| Slow installs or missed file changes in WSL | Move the project from `/mnt/c/…` into the Linux file system |

## Upgrading

```bash
npm install arethesis@latest
```

Arethesis follows semantic versioning. Before 1.0, a minor version (0.3 to 0.4) can include breaking changes, and the [changelog](../CHANGELOG.md) lists them with what to change.
