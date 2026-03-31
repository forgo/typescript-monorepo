import { libInjectCss } from "vite-plugin-lib-inject-css";
import { createReactViteConfig } from "../config/vite.react.ts";

const base = createReactViteConfig({
  packageDir: import.meta.dirname,
  entries: {
    core: "core/index.ts",
    react: "react/index.ts",
  },
});

export default {
  ...base,
  plugins: [
    // libInjectCss must come after react plugin (index 0) and before dts
    ...(base.plugins?.slice(0, 1) ?? []),
    libInjectCss(),
    ...(base.plugins?.slice(1) ?? []),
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
