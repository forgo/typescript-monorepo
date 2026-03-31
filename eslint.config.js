import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

export default [
  {
    ignores: ["**/dist", "**/coverage", "**/node_modules"],
  },
  // Base config for all TypeScript files
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: "latest",
      globals: { ...globals.browser, ...globals.node },
    },
  },
  // React rules — only for files in react/ submodules
  {
    files: ["orgxyz-*/src/react/**/*.{ts,tsx}"],
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": [
        "warn",
        { allowConstantExport: true },
      ],
    },
  },
  // Safeguard: ban cross-package filesystem imports
  {
    files: ["orgxyz-*/src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "../../orgxyz-*",
                "../../../orgxyz-*",
                "../../../../orgxyz-*",
              ],
              message:
                'Do not import across packages via the filesystem. Add the package as a dependency in package.json (e.g., "@orgxyz/util": "workspace:*") and import from "@orgxyz/util/core" instead.',
            },
          ],
        },
      ],
    },
  },
  // Safeguard: ban React imports in core submodules
  {
    files: ["orgxyz-*/src/core/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "../../orgxyz-*",
                "../../../orgxyz-*",
                "../../../../orgxyz-*",
              ],
              message:
                'Do not import across packages via the filesystem. Add the package as a dependency in package.json (e.g., "@orgxyz/util": "workspace:*") and import from "@orgxyz/util/core" instead.',
            },
            {
              group: ["react", "react-dom", "react/*", "react-dom/*"],
              message:
                "Core submodules must not depend on React. Place React code in the /react submodule.",
            },
          ],
        },
      ],
    },
  },
];
