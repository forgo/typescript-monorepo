/**
 * Build Validation Tests
 *
 * These tests inspect the dist/ output of every package to confirm that the
 * published artifacts meet structural, isolation, and optimization requirements
 * BEFORE publishing. Run locally with `pnpm validate` or in CI after build.
 *
 * What this catches that a normal build step does not:
 *  - Core submodule accidentally pulling in React or other peer deps
 *  - A package bundling a sibling @orgxyz/* package instead of externalizing it
 *  - Missing .d.ts declarations for an exported entry point
 *  - package.json `exports` field pointing to files that don't exist
 *  - CSS assets leaking into packages that should be CSS-free
 *  - Unexpected bundle size regressions
 *  - Missing typesVersions (breaks IDE auto-import)
 *  - Duplicate exported type/value names across packages (causes ambiguous auto-import)
 *  - .d.ts files with broken internal references
 */

import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { join, resolve } from "path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "..");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface PackageManifest {
  name: string;
  exports: Record<string, { types: string; import: string }>;
  typesVersions?: Record<string, Record<string, string[]>>;
  peerDependencies?: Record<string, string>;
  dependencies?: Record<string, string>;
  sideEffects?: boolean | string[];
}

/**
 * Extract all exported symbol names from a .d.ts file.
 * Matches: export declare function X, export interface X, export type X,
 * export { X }, export { X as Y }, export declare const X, etc.
 */
function extractExportedNames(dtsContent: string): string[] {
  const names: string[] = [];

  // export declare function/const/let/var/class NAME
  for (const m of dtsContent.matchAll(
    /export\s+declare\s+(?:function|const|let|var|class|enum)\s+(\w+)/g,
  )) {
    names.push(m[1]!);
  }

  // export interface NAME / export type NAME =
  for (const m of dtsContent.matchAll(/export\s+(?:interface|type)\s+(\w+)/g)) {
    names.push(m[1]!);
  }

  // export { A, B, C } or export { A as B } — from barrel re-exports
  for (const m of dtsContent.matchAll(/export\s*\{([^}]+)\}/g)) {
    const inner = m[1]!;
    for (const part of inner.split(",")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      // "type Foo" → "Foo", "Foo as Bar" → "Bar", "Foo" → "Foo"
      const cleaned = trimmed.replace(/^type\s+/, "");
      const asMatch = cleaned.match(/\w+\s+as\s+(\w+)/);
      names.push(asMatch ? asMatch[1]! : cleaned.split(/\s/)[0]!);
    }
  }

  return names;
}

/**
 * Recursively resolve all exported names from a .d.ts entry point,
 * following re-exports into sibling files within the same dist directory.
 */
function resolveAllExports(pkgDir: string, dtsRelPath: string): string[] {
  const content = readDistFile(pkgDir, dtsRelPath);
  const directNames = extractExportedNames(content);

  // Follow re-exports: export { ... } from './foo.ts' or './foo'
  const reExportPattern = /export\s*\{[^}]*\}\s*from\s*['"](\.[^'"]+)['"]/g;
  for (const m of content.matchAll(reExportPattern)) {
    let relImport = m[1]!;
    // Resolve .ts/.tsx extensions to .d.ts
    relImport = relImport.replace(/\.tsx?$/, ".d.ts");
    if (!relImport.endsWith(".d.ts")) relImport += ".d.ts";

    const dir = dtsRelPath.substring(0, dtsRelPath.lastIndexOf("/"));
    const resolvedPath = join(dir, relImport);

    if (fileExists(pkgDir, resolvedPath)) {
      const nestedContent = readDistFile(pkgDir, resolvedPath);
      directNames.push(...extractExportedNames(nestedContent));
    }
  }

  return directNames;
}

function readPkg(pkgDir: string): PackageManifest {
  return JSON.parse(
    readFileSync(join(pkgDir, "package.json"), "utf-8"),
  ) as PackageManifest;
}

function readDistFile(pkgDir: string, relPath: string): string {
  return readFileSync(join(pkgDir, relPath), "utf-8");
}

function fileExists(pkgDir: string, relPath: string): boolean {
  return existsSync(join(pkgDir, relPath));
}

function fileSizeBytes(pkgDir: string, relPath: string): number {
  return statSync(join(pkgDir, relPath)).size;
}

function listDistFiles(pkgDir: string, subdir = "dist"): string[] {
  const dir = join(pkgDir, subdir);
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      results.push(...listDistFiles(pkgDir, join(subdir, entry.name)));
    } else {
      results.push(join(subdir, entry.name));
    }
  }
  return results;
}

/** Peer deps that should NEVER appear as bundled imports in dist output. */
const PEER_DEP_IMPORT_PATTERNS = [
  /from\s+["']react["']/,
  /from\s+["']react-dom["']/,
  /from\s+["']react\/jsx-runtime["']/,
  /from\s+["']react-dom\/client["']/,
];

/** Patterns that indicate a sibling @orgxyz/* package was accidentally inlined. */
const ORGXYZ_INLINE_PATTERN = /from\s+["']\.\.\/orgxyz-/;

// ---------------------------------------------------------------------------
// Package definitions — add new packages here as the monorepo grows
// ---------------------------------------------------------------------------

interface PackageSpec {
  /** Directory name under root (e.g. "orgxyz-util") */
  dir: string;
  /** Subpath export keys expected in package.json exports */
  expectedExports: string[];
  /** Whether this package should contain zero CSS files in dist */
  cssAllowed: boolean;
  /** Names of peer dependencies that must be externalized */
  peerDeps: string[];
  /**
   * Maximum total dist size in bytes (JS + CSS + DTS).
   * Set generously — this is a regression tripwire, not a hard target.
   * Increase when you intentionally add significant code.
   */
  maxDistBytes: number;
}

const PACKAGES: PackageSpec[] = [
  {
    dir: "orgxyz-util",
    expectedExports: ["./core"],
    cssAllowed: false,
    peerDeps: [],
    maxDistBytes: 20_000,
  },
  {
    dir: "orgxyz-auth",
    expectedExports: ["./core", "./react"],
    cssAllowed: false,
    peerDeps: ["react"],
    maxDistBytes: 30_000,
  },
  {
    dir: "orgxyz-dash",
    expectedExports: ["./core", "./react"],
    cssAllowed: false,
    peerDeps: ["react"],
    maxDistBytes: 30_000,
  },
  {
    dir: "orgxyz-ui",
    expectedExports: ["./core", "./react"],
    cssAllowed: true,
    peerDeps: ["react", "react-dom"],
    maxDistBytes: 50_000,
  },
];

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

for (const spec of PACKAGES) {
  const pkgDir = join(ROOT, spec.dir);
  const pkg = readPkg(pkgDir);

  describe(`${pkg.name} — build output validation`, () => {
    // -----------------------------------------------------------------------
    // 1. STRUCTURAL: every exports entry points to real files
    // -----------------------------------------------------------------------
    describe("exports field integrity", () => {
      for (const exportPath of spec.expectedExports) {
        describe(`"${exportPath}"`, () => {
          it("is declared in package.json exports", () => {
            expect(pkg.exports).toHaveProperty(exportPath);
          });

          it("JS entry file exists", () => {
            const jsPath = pkg.exports[exportPath]!.import;
            expect(fileExists(pkgDir, jsPath)).toBe(true);
          });

          it("type declaration file exists", () => {
            const dtsPath = pkg.exports[exportPath]!.types;
            expect(fileExists(pkgDir, dtsPath)).toBe(true);
          });
        });
      }

      it("has no unexpected export paths", () => {
        const declaredPaths = Object.keys(pkg.exports);
        for (const path of declaredPaths) {
          expect(spec.expectedExports).toContain(path);
        }
      });
    });

    // -----------------------------------------------------------------------
    // 2. ISOLATION: core submodules must not import peer dependencies
    // -----------------------------------------------------------------------
    if (spec.expectedExports.includes("./core") && spec.peerDeps.length > 0) {
      describe("core submodule isolation", () => {
        it("does not import any peer dependency", () => {
          const coreJs = pkg.exports["./core"]!.import;
          if (!fileExists(pkgDir, coreJs)) return; // covered by structural test

          const content = readDistFile(pkgDir, coreJs);
          for (const pattern of PEER_DEP_IMPORT_PATTERNS) {
            expect(content).not.toMatch(pattern);
          }
        });

        it("does not import from sibling @orgxyz/* source paths", () => {
          const coreJs = pkg.exports["./core"]!.import;
          if (!fileExists(pkgDir, coreJs)) return;

          const content = readDistFile(pkgDir, coreJs);
          expect(content).not.toMatch(ORGXYZ_INLINE_PATTERN);
        });
      });
    }

    // -----------------------------------------------------------------------
    // 3. EXTERNALIZATION: peer deps are external in react submodule too
    // -----------------------------------------------------------------------
    if (spec.expectedExports.includes("./react") && spec.peerDeps.length > 0) {
      describe("react submodule externalization", () => {
        it("references peer deps as external imports (not inlined)", () => {
          const reactJs = pkg.exports["./react"]!.import;
          if (!fileExists(pkgDir, reactJs)) return;

          const content = readDistFile(pkgDir, reactJs);

          // The output should contain `from "react"` style external imports
          // (proof they weren't bundled). It should NOT contain react internals
          // like `__SECRET_INTERNALS` which would prove inlining.
          expect(content).not.toMatch(/__SECRET_INTERNALS/);
          expect(content).not.toMatch(/react-dom\/cjs/);

          // Should be a reasonably small file since react is externalized
          const size = fileSizeBytes(pkgDir, reactJs);
          expect(size).toBeLessThan(50_000); // 50KB sanity cap
        });

        it("does not inline sibling @orgxyz/* packages", () => {
          const reactJs = pkg.exports["./react"]!.import;
          if (!fileExists(pkgDir, reactJs)) return;

          const content = readDistFile(pkgDir, reactJs);

          // If this package depends on @orgxyz/util, the output should contain
          // `from "@orgxyz/util/core"` as an external, not inlined util code
          expect(content).not.toMatch(ORGXYZ_INLINE_PATTERN);
        });
      });
    }

    // -----------------------------------------------------------------------
    // 4. CSS: only allowed in packages that need it
    // -----------------------------------------------------------------------
    describe("CSS assets", () => {
      it(
        spec.cssAllowed
          ? "may contain CSS files"
          : "must not contain any CSS files",
        () => {
          const allFiles = listDistFiles(pkgDir);
          const cssFiles = allFiles.filter((f) => f.endsWith(".css"));

          if (!spec.cssAllowed) {
            expect(cssFiles).toEqual([]);
          }
        },
      );
    });

    // -----------------------------------------------------------------------
    // 5. TYPE DECLARATIONS: .d.ts quality checks
    // -----------------------------------------------------------------------
    describe("type declarations", () => {
      for (const exportPath of spec.expectedExports) {
        it(`"${exportPath}" .d.ts is non-empty and contains export`, () => {
          const dtsPath = pkg.exports[exportPath]!.types;
          if (!fileExists(pkgDir, dtsPath)) return;

          const content = readDistFile(pkgDir, dtsPath);
          expect(content.length).toBeGreaterThan(0);
          expect(content).toMatch(/export/);
        });

        it(`"${exportPath}" .d.ts.map exists (for source navigation)`, () => {
          const dtsPath = pkg.exports[exportPath]!.types;
          const mapPath = dtsPath.replace(/\.d\.ts$/, ".d.ts.map");
          expect(fileExists(pkgDir, mapPath)).toBe(true);
        });
      }
    });

    // -----------------------------------------------------------------------
    // 6. BUNDLE SIZE: regression tripwire
    // -----------------------------------------------------------------------
    describe("bundle size", () => {
      it(`total dist size is under ${(spec.maxDistBytes / 1000).toFixed(0)}KB`, () => {
        const allFiles = listDistFiles(pkgDir);
        let totalBytes = 0;
        for (const file of allFiles) {
          totalBytes += fileSizeBytes(pkgDir, file);
        }
        expect(totalBytes).toBeLessThan(spec.maxDistBytes);
      });

      // Ensure we're not shipping empty JS files where we expect real code
      if (spec.expectedExports.includes("./react")) {
        it("react submodule JS is non-trivial (has actual code)", () => {
          const reactJs = pkg.exports["./react"]!.import;
          if (!fileExists(pkgDir, reactJs)) return;

          const size = fileSizeBytes(pkgDir, reactJs);
          // An empty stub would be <100 bytes. Real externalized React code
          // with hooks/context should be at least a few hundred bytes.
          expect(size).toBeGreaterThan(100);
        });
      }
    });

    // -----------------------------------------------------------------------
    // 7. NO STRAY FILES: dist should only contain expected artifacts
    // -----------------------------------------------------------------------
    describe("no stray artifacts", () => {
      it("dist does not contain test files", () => {
        const allFiles = listDistFiles(pkgDir);
        const testFiles = allFiles.filter(
          (f) => f.includes(".test.") || f.includes(".spec."),
        );
        expect(testFiles).toEqual([]);
      });

      it("dist does not contain source maps for JS (library consumers don't need them)", () => {
        // We DO want .d.ts.map for type navigation, but .js.map files
        // increase package size. This is a preference — remove this test
        // if you decide to ship source maps.
        const allFiles = listDistFiles(pkgDir);
        const jsSourceMaps = allFiles.filter((f) => f.endsWith(".js.map"));
        expect(jsSourceMaps).toEqual([]);
      });

      it("dist does not contain node_modules", () => {
        expect(existsSync(join(pkgDir, "dist", "node_modules"))).toBe(false);
      });
    });

    // -----------------------------------------------------------------------
    // 8. INTELLISENSE: typesVersions and .d.ts reference integrity
    // -----------------------------------------------------------------------
    describe("IntelliSense / auto-import support", () => {
      it("has typesVersions matching every export path", () => {
        const raw = JSON.parse(
          readFileSync(join(pkgDir, "package.json"), "utf-8"),
        ) as PackageManifest;
        expect(raw.typesVersions).toBeDefined();
        const tv = raw.typesVersions?.["*"];
        expect(tv).toBeDefined();

        for (const exportPath of spec.expectedExports) {
          // "./core" → "core"
          const subpath = exportPath.replace(/^\.\//, "");
          expect(tv).toHaveProperty(subpath);
          expect(tv![subpath]![0]).toBe(raw.exports[exportPath]!.types);
        }
      });

      it("exports field has types condition FIRST in each entry", () => {
        const raw = JSON.parse(
          readFileSync(join(pkgDir, "package.json"), "utf-8"),
        );
        for (const exportPath of spec.expectedExports) {
          const entry = raw.exports[exportPath];
          const keys = Object.keys(entry);
          expect(keys[0]).toBe("types");
        }
      });

      for (const exportPath of spec.expectedExports) {
        it(`"${exportPath}" .d.ts internal references resolve to real files`, () => {
          const dtsPath = pkg.exports[exportPath]!.types;
          if (!fileExists(pkgDir, dtsPath)) return;

          const content = readDistFile(pkgDir, dtsPath);
          const dir = dtsPath.substring(0, dtsPath.lastIndexOf("/"));

          // Find all from './...' references
          const refs = [...content.matchAll(/from\s+['"](\.[^'"]+)['"]/g)];
          for (const ref of refs) {
            const relImport = ref[1]!;
            // Map .ts/.tsx to .d.ts for resolution check
            const dtsVariant = relImport.replace(/\.tsx?$/, ".d.ts");
            const resolvedPath = join(dir, dtsVariant);
            expect(fileExists(pkgDir, resolvedPath)).toBe(true);
          }
        });
      }
    });

    // -----------------------------------------------------------------------
    // 9. PACKAGE.JSON: publishing metadata sanity
    // -----------------------------------------------------------------------
    describe("package.json publishing metadata", () => {
      it('has "type": "module"', () => {
        const raw = JSON.parse(
          readFileSync(join(pkgDir, "package.json"), "utf-8"),
        );
        expect(raw.type).toBe("module");
      });

      it('has "files" restricted to dist/', () => {
        const raw = JSON.parse(
          readFileSync(join(pkgDir, "package.json"), "utf-8"),
        );
        expect(raw.files).toEqual(["dist"]);
      });

      it("has sideEffects configured", () => {
        const raw = JSON.parse(
          readFileSync(join(pkgDir, "package.json"), "utf-8"),
        );
        expect(raw).toHaveProperty("sideEffects");
      });

      it("has engine requirement", () => {
        const raw = JSON.parse(
          readFileSync(join(pkgDir, "package.json"), "utf-8"),
        );
        expect(raw.engines?.node).toBeDefined();
      });
    });
  });
}

// ---------------------------------------------------------------------------
// CROSS-PACKAGE: duplicate exported names (ambiguous auto-import)
// ---------------------------------------------------------------------------

describe("cross-package — no duplicate exported names", () => {
  /**
   * Build a map: exportedName → list of "@orgxyz/pkg/subpath" that export it.
   * If a name appears in 2+ packages, auto-import will be ambiguous.
   */
  const nameToSources = new Map<string, string[]>();

  for (const spec of PACKAGES) {
    const pkgDir = join(ROOT, spec.dir);
    const pkg = readPkg(pkgDir);

    for (const exportPath of spec.expectedExports) {
      const dtsPath = pkg.exports[exportPath]?.types;
      if (!dtsPath || !fileExists(pkgDir, dtsPath)) continue;

      const names = resolveAllExports(pkgDir, dtsPath);
      const qualifiedPath = `${pkg.name}/${exportPath.replace(/^\.\//, "")}`;

      for (const name of names) {
        if (!nameToSources.has(name)) {
          nameToSources.set(name, []);
        }
        nameToSources.get(name)!.push(qualifiedPath);
      }
    }
  }

  // Find all names exported by more than one package (not subpath — package)
  const duplicates = new Map<string, string[]>();
  for (const [name, sources] of nameToSources) {
    // Extract unique package names (ignore subpath differences within same package)
    const uniquePackages = [
      ...new Set(sources.map((s) => s.split("/").slice(0, 2).join("/"))),
    ];
    if (uniquePackages.length > 1) {
      duplicates.set(name, sources);
    }
  }

  if (duplicates.size === 0) {
    it("no duplicate names found across packages", () => {
      expect(duplicates.size).toBe(0);
    });
  } else {
    for (const [name, sources] of duplicates) {
      it(`"${name}" is exported by multiple packages: ${sources.join(", ")} — consider renaming to avoid ambiguous auto-import`, () => {
        // This is a hard failure. If two packages export the same name,
        // the developer's IDE will show both and they'll have to pick manually.
        // Prefix with the domain: AuthConfig, DashboardConfig — not just Config.
        expect.fail(
          `"${name}" is exported by: ${sources.join(", ")}. ` +
            `Rename to be package-specific (e.g., prefix with domain name) ` +
            `so auto-import suggestions are unambiguous.`,
        );
      });
    }
  }
});
