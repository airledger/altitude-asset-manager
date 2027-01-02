import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  // The live app at the repo root and the edge function (Deno) are linted separately after the rebuild.
  { ignores: ["**/dist/**", "**/node_modules/**", "*.js", "!eslint.config.js", "supabase/functions/**", "coverage/**", "apps/mobile/android/**", "apps/mobile/ios/**"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ["worker/**/*.js", "apps/web/public/sw.js"],
    languageOptions: { globals: globals.serviceworker },
  },
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
    plugins: { "react-hooks": reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // `const { error: _, ...rest } = item` is how a field is left out.
    files: ["**/*.{ts,tsx}"],
    rules: { "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true }] },
  },
);
