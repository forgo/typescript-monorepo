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
