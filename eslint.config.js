import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores(["helper/", ".claude/", ".orchestrator/", "dist/", ".wrangler/", "public/", "worker-configuration.d.ts"]),
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  // TypeScript already checks for undefined names.
  { rules: { "no-undef": "off" } },
]);
