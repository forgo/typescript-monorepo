import { createReactViteConfig } from "../config/vite.react.ts";

export default createReactViteConfig({
  packageDir: import.meta.dirname,
  entries: {
    core: "core/index.ts",
    react: "react/index.ts",
  },
});
