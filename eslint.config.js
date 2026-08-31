import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

// Config mínima y útil, no un corsé. Lo que de verdad importa en esta app son las
// reglas de hooks: casi todo el estado vive en GymContext y una dependencia mal
// puesta en un useMemo/useCallback rompe la memoización en silencio.
export default [
  { ignores: ["dist/**", "node_modules/**", "public/**"] },

  // Código de la app (navegador)
  {
    files: ["src/**/*.{js,jsx}"],
    ...js.configs.recommended,
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...js.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      // `catch {}` vacío se usa a propósito por todas partes (localStorage lleno,
      // navigator.vibrate inexistente, autoplay bloqueado…). Lo demás sí avisa.
      "no-empty": ["error", { allowEmptyCatch: true }],
      // Variables sin usar: error, salvo las que se descartan a propósito con _.
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },

  // Tests (Vitest)
  {
    files: ["src/**/*.test.{js,jsx}"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },

  // Scripts de build (Node)
  {
    files: ["scripts/**/*.mjs", "*.config.js"],
    ...js.configs.recommended,
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
      globals: globals.node,
    },
    rules: { ...js.configs.recommended.rules, "no-empty": ["error", { allowEmptyCatch: true }] },
  },
];
