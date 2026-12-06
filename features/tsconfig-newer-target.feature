Feature: tsconfig with options unknown to the installed TypeScript

Scenario: target and lib newer than the installed TypeScript
  Given file "tsconfig.json" is
    """
    {
    "compilerOptions": {
      "target": "ES2023",
      "lib": ["ES2023", "DOM"]
    },
    "include": ["**/*.ts"]
    }
    """
  And file "a.ts" is export const a = 1; export const b = 2;
  And file "b.ts" is import { a } from './a';
  When analyzing "tsconfig.json"
  Then the result is { "unusedExports": { "a.ts": ["b"] } }
