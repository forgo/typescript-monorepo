import react from "@vitejs/plugin-react-swc";
import type { UserConfig } from "vite";
import { createViteConfig, type OrgXyzViteOptions } from "./vite.base.ts";

export type { OrgXyzViteOptions };

export function createReactViteConfig(options: OrgXyzViteOptions): UserConfig {
  const reactExternals = [
    "react",
    "react/jsx-runtime",
    "react-dom",
    "react-dom/client",
  ];

  const base = createViteConfig({
    ...options,
    external: [...(options.external ?? []), ...reactExternals],
  });

  return {
    ...base,
    plugins: [react(), ...(base.plugins ?? [])],
  };
}
