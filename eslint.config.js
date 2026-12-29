import js from "@eslint/js";
import * as espree from "espree";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/**", "node_modules/**", "site/**", "release/**", "logs/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-console": ["error", { allow: ["error"] }],
    },
  },
  {
    // ExtendScript: ECMAScript 3, with Audition's own objects.
    files: ["audition-scripts/**/*.jsx"],
    languageOptions: { ecmaVersion: 3, sourceType: "script", parser: espree, parserOptions: { ecmaVersion: 3 } },
    rules: { "no-undef": "off", "no-nested-ternary": "error", "no-var": "off", "@typescript-eslint/no-unused-vars": "off" },
  },
  {
    // The panel runs in the browser that Adobe applications contain.
    files: ["audition-scripts/panel/*.js"],
    languageOptions: { sourceType: "script", globals: { window: "readonly", document: "readonly", setInterval: "readonly" } },
    rules: { "no-var": "off" },
  },
  {
    files: ["scripts/**/*.{ts,mjs}", "tests/**"],
    languageOptions: { globals: { console: "readonly", process: "readonly", fetch: "readonly", setTimeout: "readonly", URL: "readonly" } },
    rules: { "no-console": "off", "@typescript-eslint/no-explicit-any": "off" },
  },
);
