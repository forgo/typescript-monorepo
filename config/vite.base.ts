import { resolve } from "path";
import { defineConfig, type UserConfig } from "vite";
import dts from "vite-plugin-dts";

export interface OrgXyzViteOptions {
  /** Absolute path to the package root (pass import.meta.dirname) */
  packageDir: string;
  /**
   * Map of submodule names to entry files relative to src/.
   * Example: { core: "core/index.ts", react: "react/index.ts" }
   */
  entries: Record<string, string>;
  /** Additional packages to externalize beyond @orgxyz/* and node:* builtins */
  external?: (string | RegExp)[];
}

export function createViteConfig(options: OrgXyzViteOptions): UserConfig {
  const { packageDir, entries, external = [] } = options;

  const input: Record<string, string> = {};
  for (const [name, entryFile] of Object.entries(entries)) {
    input[`${name}/index`] = resolve(packageDir, "src", entryFile);
  }

  return defineConfig({
    plugins: [
      dts({
        include: ["src"],
        exclude: ["**/*.test.ts", "**/*.test.tsx"],
        rollupTypes: false,
      }),
    ],
    build: {
      lib: {
        entry: input,
        formats: ["es"],
      },
      outDir: resolve(packageDir, "dist"),
      emptyOutDir: true,
      rollupOptions: {
        external: [/^@orgxyz\//, /^node:/, ...external],
        output: {
          entryFileNames: "[name].js",
          chunkFileNames: "_shared/[name]-[hash].js",
          preserveModules: false,
        },
      },
      copyPublicDir: false,
    },
  }) satisfies UserConfig;
}
