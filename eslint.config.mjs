import js from "@eslint/js";
import globals from "globals";
import { defineConfig } from "eslint/config";
import cspellPlugin from "@cspell/eslint-plugin";

export default defineConfig([
  { files: ["**/*.{js,mjs,cjs}"], plugins: { js }, extends: ["js/recommended"], languageOptions: { globals: globals.browser } },
  { files: ["**/*.js"], languageOptions: { sourceType: "commonjs" } },
  {
    languageOptions: {
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },

    rules: {
      "no-warning-comments": ["warn", { 
        "terms": ["note", "todo", "notice"], 
        "location": "anywhere" 
      }]
    },
  },
/*  {
    plugins: {
      "@cspell": cspellPlugin,
    },
    rules: {
      "@cspell/spellchecker": [
        "warn",
        {
          checkStrings: true,
          checkComments: true,
          checkIdentifiers: false, // Ignores variable and function names
          checkJSXText: true,
          cspell: { words: [
            "grbl", "gcode", "g-code",
          ]},
        },
      ],
    },
  },*/
]);
