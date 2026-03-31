import { createViteConfig } from "../config/vite.base.ts";

export default createViteConfig({
  packageDir: import.meta.dirname,
  entries: {
    core: "core/index.ts",
  },
});
