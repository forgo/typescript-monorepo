# orgxyz-typescript

A monorepo of independently versioned TypeScript libraries under the `@orgxyz` scope. Each top-level `orgxyz-*` directory is a standalone npm package, published and consumed independently. Within a package, subpath exports enable code-splitting so consumers import only what they need.

## Packages

| Package        | npm name       | Purpose                                                                                                                                                                                                                           |
| -------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `orgxyz-util/` | `@orgxyz/util` | Zero-dependency, pure functional TypeScript utilities (time formatting, math, etc.). Intended to be lightweight and cross-cutting — used by any app or library without pulling in frameworks or runtime side effects.             |
| `orgxyz-auth/` | `@orgxyz/auth` | Authentication types, session management, and token handling. The `./core` export provides framework-agnostic interfaces. The `./react` export provides hooks and context providers for React apps.                               |
| `orgxyz-dash/` | `@orgxyz/dash` | Dashboard configuration, widget types, and layout logic. Same split: `./core` for types and pure logic, `./react` for React bindings. Can be extended with additional subpath exports for heavy integrations (e.g., `./diagram`). |
| `orgxyz-ui/`   | `@orgxyz/ui`   | React component library with CSS modules. `./core` exports design tokens and type definitions. `./react` exports styled components. This is the only package that ships CSS.                                                      |

### Why separate packages?

Each package has a **different dependency footprint**. `@orgxyz/util` has zero dependencies and works everywhere. `@orgxyz/ui` requires React, react-dom, and ships CSS. A backend service should be able to `npm install @orgxyz/util` without touching React. An admin dashboard can install `@orgxyz/dash` and `@orgxyz/ui` together. By versioning independently, a breaking change in `@orgxyz/ui` doesn't force consumers of `@orgxyz/util` to update anything.

### Why subpath exports within a package?

Within `@orgxyz/dash`, someone building a vanilla TypeScript SDK might only need the type definitions:

```ts
import type { DashboardConfig } from "@orgxyz/dash/core";
```

This import resolves to a JS file that contains zero React code. It will not pull `react` into the consumer's bundle, even as an unused dependency. A React app that needs interactive dashboard components imports from a different entry point:

```ts
import { useDashboard } from "@orgxyz/dash/react";
```

This works because each subpath maps to a separate build output. The `./core` and `./react` entry points are built as independent Rollup chunks. Shared code between them (like a type re-export) goes into a `_shared/` chunk, but the dependency graph never flows backward — `core` never imports from `react`.

---

## Getting Started

```bash
# Clone and install
git clone <repo-url> orgxyz-ts
cd orgxyz-ts
corepack enable               # enables pnpm via the packageManager field
pnpm install

# Development commands
pnpm build                    # build all packages
pnpm typecheck                # type-check all packages via project references
pnpm lint                     # lint all source files
pnpm test:ci                  # run all unit tests with coverage
pnpm validate                 # run build validation tests (90 tests checking dist/ output)
pnpm clean                    # remove all dist/ directories
pnpm check:boundaries         # scan for cross-package filesystem imports
```

### Building a single package

```bash
pnpm --filter @orgxyz/dash run build       # build @orgxyz/dash only
pnpm --filter "@orgxyz/dash..." run build  # build @orgxyz/dash AND its workspace dependencies
```

The `...` suffix is important. `@orgxyz/dash` depends on `@orgxyz/util`, so `"@orgxyz/dash..."` builds `@orgxyz/util` first, then `@orgxyz/dash`. Without it, you'd be building against a potentially stale `@orgxyz/util`.

---

## How Code-Splitting Works

Every package with multiple concerns uses **subpath exports** in `package.json`:

```json
{
  "exports": {
    "./core": {
      "types": "./dist/core/index.d.ts",
      "import": "./dist/core/index.js"
    },
    "./react": {
      "types": "./dist/react/index.d.ts",
      "import": "./dist/react/index.js"
    }
  }
}
```

The `types` condition is resolved by TypeScript. The `import` condition is resolved by any ESM-aware bundler or Node.js. Each path points to a **separate file** in `dist/`, built from a **separate entry point** in `src/`.

Every package also includes a `typesVersions` field that mirrors the `exports` entries:

```json
{
  "typesVersions": {
    "*": {
      "core": ["./dist/core/index.d.ts"],
      "react": ["./dist/react/index.d.ts"]
    }
  }
}
```

This enables TypeScript's language server to **discover all available subpaths** for auto-import suggestions. Without it, typing `AuthConfig` in a consumer project may not offer `import type { AuthConfig } from "@orgxyz/auth/core"` until you've already imported something from that package manually. With `typesVersions`, the suggestion appears immediately.

**Two rules that make this work:**

1. **`types` must be the first key** in every `exports` entry. TypeScript stops at the first condition it can resolve — if `import` comes first, some TS configurations will resolve the `.js` file instead of the `.d.ts`.
2. **`typesVersions` paths must exactly match `exports` types paths.** The validation suite (`pnpm validate`) checks both of these automatically.

### Directory layout (using `@orgxyz/dash` as an example)

```
orgxyz-dash/
  src/
    core/
      index.ts          ← entry point for "./core"
      types.ts          ← pure TypeScript types/interfaces
    react/
      index.ts          ← entry point for "./react"
      DashboardProvider.tsx
  dist/                  ← built output
    core/
      index.js          ← 0 bytes when only re-exporting types
      index.d.ts
    react/
      index.js          ← contains React hooks, externalizes "react"
      index.d.ts
    _shared/             ← appears if core and react share runtime code
      helpers-abc123.js
```

### The golden rule

**`src/core/` must never import from `src/react/`.**

The reverse is fine: `src/react/` can import from `src/core/` to reuse types and pure logic. This one-directional dependency ensures that importing `./core` never pulls in React.

This rule is enforced at three levels:

1. **ESLint** — An `no-restricted-imports` rule fires in your editor with a red underline and explains exactly how to fix it.
2. **TypeScript** — `verbatimModuleSyntax` forces `import type` for type-only imports, guaranteeing zero runtime code for type re-exports.
3. **Build validation** — `pnpm validate` inspects `dist/core/index.js` and fails if it contains any `from "react"` import.

### Naming exports for unambiguous auto-import

When a consumer types a symbol name, TypeScript shows all packages that export it. If `@orgxyz/auth/core` and `@orgxyz/dash/core` both export `Config`, the developer gets two suggestions and has to pick — defeating the purpose of auto-import.

**Prefix exported names with their domain:**

```ts
// GOOD — unambiguous, auto-import "just works"
export interface AuthConfig { ... }
export interface AuthSession { ... }
export type AuthStatus = ...
export interface DashboardConfig { ... }
export type DashboardStatus = ...
export type WidgetType = ...

// BAD — ambiguous across packages, forces manual disambiguation
export interface Config { ... }
export interface Session { ... }
export type Status = ...
```

The validation suite (`pnpm validate`) scans every package's `.d.ts` output and **fails if the same name is exported by multiple packages**. If you hit this, rename one of the exports to be more specific.

---

## How to Add a New `@orgxyz` Package

Let's say you're creating `@orgxyz/notify` — a notification/toast system.

### 1. Create the directory structure

```
orgxyz-notify/
  src/
    core/
      index.ts
      types.ts
    react/           ← only if this package has React bindings
      index.ts
  package.json
  tsconfig.json
  vite.config.ts
  vitest.config.ts
```

### 2. Write `package.json`

```json
{
  "name": "@orgxyz/notify",
  "version": "0.1.0",
  "type": "module",
  "sideEffects": false,
  "engines": { "node": ">=22.0.0" },
  "files": ["dist"],
  "scripts": {
    "build": "vite build",
    "test": "vitest --ui",
    "test:ci": "vitest --coverage --silent --run",
    "typecheck": "tsc --noEmit"
  },
  "exports": {
    "./core": {
      "types": "./dist/core/index.d.ts",
      "import": "./dist/core/index.js"
    },
    "./react": {
      "types": "./dist/react/index.d.ts",
      "import": "./dist/react/index.js"
    }
  },
  "typesVersions": {
    "*": {
      "core": ["./dist/core/index.d.ts"],
      "react": ["./dist/react/index.d.ts"]
    }
  },
  "peerDependencies": {
    "react": "^19.0.0"
  },
  "peerDependenciesMeta": {
    "react": { "optional": true }
  },
  "devDependencies": {
    "@types/react": "^19.1.0",
    "@vitejs/plugin-react-swc": "catalog:",
    "react": "^19.1.0",
    "typescript": "catalog:",
    "vite": "catalog:",
    "vite-plugin-dts": "catalog:",
    "vitest": "catalog:",
    "@vitest/coverage-v8": "catalog:"
  }
}
```

Key decisions to make:

- **No React at all?** (like `@orgxyz/util`) — Remove the `./react` export, `peerDependencies`, `peerDependenciesMeta`, and React-related devDeps. Use `createViteConfig` in your Vite config instead of `createReactViteConfig`.
- **Ships CSS?** — Change `"sideEffects": false` to `"sideEffects": ["**/*.css"]`. See the [CSS Modules section](#adding-css-modules) below.
- **Depends on another `@orgxyz` package?** — Add it to `dependencies` with `"@orgxyz/util": "workspace:*"`. See [dependency management](#dependency-management).

### 3. Write `tsconfig.json`

```json
{
  "extends": "../config/tsconfig.base.json",
  "compilerOptions": {
    "composite": true,
    "jsx": "react-jsx",
    "rootDir": "src",
    "outDir": "dist",
    "declarationDir": "dist"
  },
  "include": ["src"],
  "exclude": ["**/*.test.ts", "**/*.test.tsx"],
  "references": [{ "path": "../orgxyz-util" }]
}
```

Omit `"jsx": "react-jsx"` if the package has no React code. Only list packages you actually depend on in `references`.

### 4. Write `vite.config.ts`

```ts
// For packages WITH React:
import { createReactViteConfig } from "../config/vite.react.ts";

export default createReactViteConfig({
  packageDir: import.meta.dirname,
  entries: {
    core: "core/index.ts",
    react: "react/index.ts",
  },
});

// For packages WITHOUT React (like @orgxyz/util):
import { createViteConfig } from "../config/vite.base.ts";

export default createViteConfig({
  packageDir: import.meta.dirname,
  entries: {
    core: "core/index.ts",
  },
});
```

### 5. Write `vitest.config.ts`

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    passWithNoTests: true,
    include: ["src/**/*.test.{ts,tsx}"],
    coverage: {
      include: ["src/**"],
      exclude: ["**/node_modules/**", "**/*.d.ts"],
    },
  },
});
```

### 6. Register the package

Add a project reference in root `tsconfig.json`:

```json
{
  "files": [],
  "references": [
    { "path": "orgxyz-util" },
    { "path": "orgxyz-auth" },
    { "path": "orgxyz-dash" },
    { "path": "orgxyz-ui" },
    { "path": "orgxyz-notify" }
  ]
}
```

Add a validation spec in `tests/validate-builds.test.ts` in the `PACKAGES` array:

```ts
{
  dir: "orgxyz-notify",
  expectedExports: ["./core", "./react"],
  cssAllowed: false,
  peerDeps: ["react"],
  maxDistBytes: 30_000,
},
```

### 7. Install and verify

```bash
pnpm install
pnpm --filter "@orgxyz/notify..." run build
pnpm validate
```

---

## How to Add a Feature to an Existing Package

### Adding to a `core` submodule

Place new files in `src/core/` and re-export from `src/core/index.ts`. Core code must be:

- Pure TypeScript (no React, no DOM APIs unless explicitly needed)
- Free of side effects
- Importable by anyone, including Node.js servers and non-React frontends

```ts
// orgxyz-dash/src/core/widget-utils.ts
import type { WidgetConfig } from "./types.ts";

export function sortWidgets(widgets: readonly WidgetConfig[]): WidgetConfig[] {
  return [...widgets].sort(
    (a, b) =>
      a.position.row - b.position.row || a.position.col - b.position.col,
  );
}
```

```ts
// orgxyz-dash/src/core/index.ts — add the export
export { sortWidgets } from "./widget-utils.ts";
```

### Adding to a `react` submodule

Place new files in `src/react/` and re-export from `src/react/index.ts`. React code can import from `src/core/`:

```ts
// orgxyz-dash/src/react/useWidgets.ts
import { sortWidgets } from "../core/widget-utils.ts";
import type { WidgetConfig } from "../core/types.ts";
import { useMemo } from "react";

export function useWidgets(widgets: readonly WidgetConfig[]) {
  return useMemo(() => sortWidgets(widgets), [widgets]);
}
```

The `import type` for `WidgetConfig` is enforced by `verbatimModuleSyntax` — TypeScript will error if you use `import { WidgetConfig }` without `type` when `WidgetConfig` is only a type.

---

## Dependency Management

This is critical to get right. Each kind of dependency has a specific purpose and a specific place in `package.json`.

### `dependencies` — shipped with the package

Use for code your library **calls at runtime** and that consumers should not need to install themselves.

```json
"dependencies": {
  "@orgxyz/util": "workspace:*"
}
```

When published, `workspace:*` is replaced by the actual version (e.g., `"@orgxyz/util": "^0.1.0"`). The consumer's package manager installs it automatically.

**When to use:** Another `@orgxyz` package, small runtime helpers (like a date library) that are implementation details, not API surface.

### `peerDependencies` — provided by the consumer

Use for frameworks and large libraries that the **consumer already has** and that **should not be duplicated** in the bundle.

```json
"peerDependencies": {
  "react": "^19.0.0"
},
"peerDependenciesMeta": {
  "react": { "optional": true }
}
```

Marking a peer dependency `optional: true` means consumers of `./core` don't need to install React at all. Only consumers of `./react` need it.

**When to use:** React, react-dom, and any heavy library that multiple packages in the consumer's app might share (e.g., `@tanstack/react-query`, `rxjs`).

**Externalization:** Peer dependencies must also be externalized in the Vite build config so they are NOT bundled into the output. React and react-dom are already handled by `createReactViteConfig`. For additional peer deps, pass them via the `external` option:

```ts
// vite.config.ts
export default createReactViteConfig({
  packageDir: import.meta.dirname,
  entries: { core: "core/index.ts", react: "react/index.ts" },
  external: ["rxjs", "@tanstack/react-query"],
});
```

### `devDependencies` — build and test only

Use for tools needed during development that are NOT shipped in the published package.

```json
"devDependencies": {
  "typescript": "catalog:",
  "vite": "catalog:",
  "vitest": "catalog:"
}
```

The `"catalog:"` syntax resolves to the version defined in `pnpm-workspace.yaml`, ensuring every package uses the same version of shared tools.

**When to use:** TypeScript, Vite, vitest, ESLint plugins, `@types/*` packages, React (for packages where React is a peer dep — you need it installed locally to build and test, but consumers provide their own).

### Checklist: adding a new runtime dependency

1. Decide: is it a `dependency` or `peerDependency`?
   - Small, internal, implementation detail → `dependency`
   - Large, framework-like, consumer probably already has it → `peerDependency`
2. If `peerDependency`: add `peerDependenciesMeta` with `optional: true` if only some subpaths need it
3. If `peerDependency`: add it to `external` in `vite.config.ts`
4. Add it to `devDependencies` too (you need it installed locally to build)
5. Run `pnpm install` then `pnpm build` then `pnpm validate`
6. The validation tests will catch it if the dependency leaked into a core submodule or was accidentally bundled

---

## Adding a New Subpath Export (Code-Splitting Within a Package)

This is how you add something like `@orgxyz/dash/diagram` — a heavy integration that consumers should only pay for when they import it.

### 1. Create the source directory

```
orgxyz-dash/
  src/
    core/
    react/
    diagram/                 ← new subpath
      index.ts               ← entry point
      DiagramWidget.tsx
      diagram-engine.ts
```

### 2. Add the export to `package.json`

```json
{
  "exports": {
    "./core": {
      "types": "./dist/core/index.d.ts",
      "import": "./dist/core/index.js"
    },
    "./react": {
      "types": "./dist/react/index.d.ts",
      "import": "./dist/react/index.js"
    },
    "./diagram": {
      "types": "./dist/diagram/index.d.ts",
      "import": "./dist/diagram/index.js"
    }
  },
  "typesVersions": {
    "*": {
      "core": ["./dist/core/index.d.ts"],
      "react": ["./dist/react/index.d.ts"],
      "diagram": ["./dist/diagram/index.d.ts"]
    }
  }
}
```

Always add new subpaths to **both** `exports` and `typesVersions`. The validation suite will fail if they're out of sync.

### 3. Add the entry to `vite.config.ts`

```ts
export default createReactViteConfig({
  packageDir: import.meta.dirname,
  entries: {
    core: "core/index.ts",
    react: "react/index.ts",
    diagram: "diagram/index.ts", // ← new entry
  },
  external: ["d3", "dagre"], // ← externalize heavy diagram deps
});
```

### 4. Add the diagram dependencies

If `@orgxyz/dash/diagram` wraps a heavy library like `d3` or `dagre`:

```json
{
  "peerDependencies": {
    "react": "^19.0.0",
    "d3": "^7.0.0",
    "dagre": "^0.8.0"
  },
  "peerDependenciesMeta": {
    "react": { "optional": true },
    "d3": { "optional": true },
    "dagre": { "optional": true }
  }
}
```

Mark them `optional` so consumers who only use `./core` or `./react` don't need `d3` installed.

### 5. Update the validation tests

In `tests/validate-builds.test.ts`, update the spec:

```ts
{
  dir: "orgxyz-dash",
  expectedExports: ["./core", "./react", "./diagram"],
  cssAllowed: false,
  peerDeps: ["react", "d3", "dagre"],
  maxDistBytes: 50_000,  // bump if needed
},
```

### 6. Build and verify

```bash
pnpm --filter "@orgxyz/dash..." run build
pnpm validate
```

The validation suite will confirm:

- `dist/diagram/index.js` and `dist/diagram/index.d.ts` exist
- `dist/core/index.js` does not reference `d3` or `dagre`
- Bundle size is within limits

### How consumers use it

```ts
// Static import — the diagram chunk is included in the consumer's bundle
import { DiagramWidget } from "@orgxyz/dash/diagram";

// Dynamic import — the diagram chunk is lazy-loaded at runtime
const { DiagramWidget } = await import("@orgxyz/dash/diagram");
```

---

## Dynamic Imports — Deep Dive

Dynamic imports are the consumer's tool for lazy-loading heavy subpath exports. They work out of the box with this setup because each subpath is a separate file in `dist/`.

### How it works end-to-end

1. **Library side (this repo):** Each subpath export maps to a separate JS file. When `@orgxyz/dash` is published, the tarball contains `dist/core/index.js`, `dist/react/index.js`, and `dist/diagram/index.js` as independent files.

2. **Consumer's bundler (Vite, webpack, etc.):** When the consumer writes `await import("@orgxyz/dash/diagram")`, their bundler resolves the `exports` field in `@orgxyz/dash/package.json`, finds `./dist/diagram/index.js`, and creates a **separate chunk** for it. This chunk is only loaded when the `import()` call executes.

3. **Runtime:** The browser fetches the diagram chunk only when the user navigates to a page that triggers the `import()`. React, d3, dagre, and the dashboard code all stay in separate chunks.

### React.lazy pattern

```tsx
import { Suspense, lazy } from "react";

// This creates a code-split boundary — DiagramWidget is in its own chunk
const DiagramWidget = lazy(() =>
  import("@orgxyz/dash/diagram").then((m) => ({ default: m.DiagramWidget })),
);

function DashboardPage() {
  return (
    <Suspense fallback={<div>Loading diagram...</div>}>
      <DiagramWidget config={dashConfig} />
    </Suspense>
  );
}
```

### Route-level splitting with React Router

```tsx
const DiagramPage = lazy(() =>
  import("@orgxyz/dash/diagram").then((m) => ({ default: m.DiagramWidget })),
);

const routes = [
  { path: "/dashboard", element: <DashboardLayout /> },
  { path: "/dashboard/diagram", element: <DiagramPage /> },
];
```

The `/dashboard` route loads `@orgxyz/dash/react` (lightweight). The `/dashboard/diagram` route lazily loads `@orgxyz/dash/diagram` (heavy) only when visited.

### What the consumer's Vite build produces

```
dist/
  assets/
    dashboard-B3kx9.js        ← @orgxyz/dash/react chunk
    diagram-Hq2mN.js          ← @orgxyz/dash/diagram chunk (lazy loaded)
    vendor-react-f8K2x.js     ← shared React chunk
    vendor-d3-Lm4pQ.js        ← d3 chunk (only loaded with diagram)
```

This works because:

- `@orgxyz/dash/react` and `@orgxyz/dash/diagram` are separate `import()` targets
- The consumer's bundler deduplicates shared deps (React) into a common chunk
- `d3` and `dagre` are only referenced by the diagram chunk, so they're split out

### Writing library code that supports this

Inside your subpath module, there's nothing special to do. Just export your components and hooks normally:

```ts
// orgxyz-dash/src/diagram/index.ts
export { DiagramWidget } from "./DiagramWidget.tsx";
export type { DiagramConfig } from "./types.ts";
```

The consumer decides whether to `import` (static, bundled eagerly) or `import()` (dynamic, lazy-loaded). Your job is to keep each subpath's dependency graph clean so the consumer gets the smallest possible chunk.

**Tip:** If a subpath has heavy initialization (e.g., loading a WASM module), export an `init()` function rather than running it at module scope. This gives the consumer full control:

```ts
// orgxyz-dash/src/diagram/index.ts
export async function initDiagramEngine() {
  const wasm = await import("./diagram-engine.wasm");
  return wasm.initialize();
}
```

---

## Adding CSS Modules

Only `@orgxyz/ui` currently ships CSS. If a new package needs CSS modules:

### 1. Install `vite-plugin-lib-inject-css`

```json
"devDependencies": {
  "vite-plugin-lib-inject-css": "^2.2.0"
}
```

### 2. Extend the Vite config

```ts
import { libInjectCss } from "vite-plugin-lib-inject-css";
import { createReactViteConfig } from "../config/vite.react.ts";

const base = createReactViteConfig({
  packageDir: import.meta.dirname,
  entries: { core: "core/index.ts", react: "react/index.ts" },
});

export default {
  ...base,
  plugins: [
    ...(base.plugins?.slice(0, 1) ?? []), // react plugin first
    libInjectCss(), // CSS injection second
    ...(base.plugins?.slice(1) ?? []), // dts plugin last
  ],
  css: {
    modules: {
      localsConvention: "camelCaseOnly" as const,
    },
  },
  build: {
    ...base.build,
    rollupOptions: {
      ...base.build?.rollupOptions,
      output: {
        ...(base.build?.rollupOptions as Record<string, unknown>)?.output,
        assetFileNames: "assets/[name][extname]",
      },
    },
  },
};
```

### 3. Add the CSS type declaration

Create `src/react/css.d.ts`:

```ts
declare module "*.module.css" {
  const classes: Readonly<Record<string, string>>;
  export default classes;
}
```

### 4. Update `sideEffects` in `package.json`

```json
"sideEffects": ["**/*.css"]
```

This tells bundlers that CSS imports have side effects and must not be tree-shaken away. Without this, a consumer's build might drop your styles.

### 5. Update the validation spec

Set `cssAllowed: true` for the package in `tests/validate-builds.test.ts`.

---

## Version Consistency

Shared tool versions are pinned via **pnpm catalogs** in `pnpm-workspace.yaml`:

```yaml
catalog:
  typescript: "~5.8.2"
  vite: "^6.2.0"
  vitest: "^3.1.0"
  "@vitejs/plugin-react-swc": "^4.1.0"
  "@vitest/coverage-v8": "^3.1.0"
  vite-plugin-dts: "^4.5.0"
```

Packages reference these with `"vite": "catalog:"` in their `devDependencies`. This guarantees every package resolves the exact same version. When upgrading Vite, change it once in the catalog and run `pnpm install`.

---

## Safeguards

### Package boundary enforcement

Five layers prevent developers from importing across packages via filesystem paths:

| Layer            | Where               | What happens                                                                   |
| ---------------- | ------------------- | ------------------------------------------------------------------------------ |
| ESLint           | IDE (red underline) | `no-restricted-imports` fires on `../../orgxyz-*` patterns with a fix message  |
| ESLint           | IDE (red underline) | Separate rule blocks `react` imports in `src/core/` directories                |
| Pre-commit hook  | `git commit`        | `scripts/check-package-boundaries.sh` scans staged files and blocks the commit |
| CI workflow      | Pull request        | Same script runs on all source files with `::error` annotations on the PR diff |
| Build validation | `pnpm validate`     | Inspects `dist/` output to confirm core submodules have zero peer dep imports  |

### Build validation (`pnpm validate`)

90 tests across all packages that verify:

- Every `exports` path in `package.json` points to a real `.js` and `.d.ts` file
- Core submodule JS has zero React/peer-dep imports
- React submodule JS externalizes React (not inlined)
- No `@orgxyz/*` sibling code is inlined into any bundle
- CSS files only exist in packages that need them
- Type declarations are non-empty and have source maps
- Total dist size per package stays under a configurable threshold
- No test files, JS source maps, or `node_modules` leak into dist
- `package.json` metadata (`type`, `files`, `sideEffects`, `engines`) is correct

Add new packages to the `PACKAGES` array in `tests/validate-builds.test.ts`.

---

## CI/CD

### Pull requests

`pull-request.yml` detects which packages changed using `git diff` against the base branch. Only affected packages are built and tested. Changes to `config/`, root `package.json`, or `tsconfig.json` trigger all packages.

### Releases

`release.yml` is a manual workflow dispatch. Select the package, version (MAJOR.MINOR.PATCH), and release type (alpha, beta, rc, official). Pre-releases append the type and commit hash: `0.2.0-alpha.a1b2c3d`.

The reusable `package.yml` workflow handles lint, typecheck, test, build, validation, and publish (stubbed for Artifactory — see TODO in the workflow).

---

## Quick Reference

### I want to...

| Goal                                 | Do this                                                                                                        |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Create a new `@orgxyz` package       | Follow [How to Add a New `@orgxyz` Package](#how-to-add-a-new-orgxyz-package)                                  |
| Add a feature to an existing package | Add files to `src/core/` or `src/react/`, re-export from `index.ts`                                            |
| Add a new code-split subpath         | Follow [Adding a New Subpath Export](#adding-a-new-subpath-export-code-splitting-within-a-package)             |
| Add a runtime dependency             | Add to `dependencies`, run `pnpm install`, `pnpm build`, `pnpm validate`                                       |
| Add a peer dependency                | Add to `peerDependencies` + `peerDependenciesMeta`, add to `external` in Vite config, add to `devDependencies` |
| Use a shared tool version            | Use `"catalog:"` in `devDependencies`, define the version in `pnpm-workspace.yaml`                             |
| Validate before publishing           | `pnpm build && pnpm validate`                                                                                  |
| See what changed                     | `pnpm lint && pnpm typecheck && pnpm test:ci && pnpm validate`                                                 |
