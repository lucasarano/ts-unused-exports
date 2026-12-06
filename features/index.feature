Feature: directory indices

Scenario: Import '.'
  Given file "index.ts" is export const a = 1;
  And file "a.ts" is import { a } from '.';
  When analyzing "tsconfig.json"
  Then the result is { "unusedExports": {} }

Scenario: Import '.' TSX
  Given file "index.tsx" is export const a = 1;
  And file "a.ts" is import { a } from '.';
  When analyzing "tsconfig.json"
  Then the result is { "unusedExports": {} }

Scenario: Import './index'
  Given file "index.ts" is export const a = 1;
  And file "a.ts" is import { a } from './index';
  When analyzing "tsconfig.json"
  Then the result is { "unusedExports": {} }

Scenario: Import './index.js'
  Given file "index.ts" is export const a = 1;
  And file "a.ts" is import { a } from './index.js';
  When analyzing "tsconfig.json"
  Then the result is { "unusedExports": {} }

Scenario: Import './index.mjs'
  Given file "index.mts" is export const a = 1;
  And file "a.ts" is import { a } from './index.mjs';
  When analyzing "tsconfig.json"
  Then the result is { "unusedExports": {} }

Scenario: Import './index.cjs'
  Given file "index.cts" is export const a = 1;
  And file "a.ts" is import { a } from './index.cjs';
  When analyzing "tsconfig.json"
  Then the result is { "unusedExports": {} }

Scenario: Import './index' TSX
  Given file "index.tsx" is export const a = 1;
  And file "a.ts" is import { a } from './index';
  When analyzing "tsconfig.json"
  Then the result is { "unusedExports": {} }

Scenario: Import directory index
  Given file "stuff/index.ts" is export const a = 1;
  And file "a.ts" is import { a } from './stuff';
  When analyzing "tsconfig.json"
  Then the result is { "unusedExports": {} }

Scenario: Import directory index TSX
  Given file "stuff/index.tsx" is export const a = 1;
  And file "a.ts" is import { a } from './stuff';
  When analyzing "tsconfig.json"
  Then the result is { "unusedExports": {} }

Scenario: Import '.' in subdir
  Given file "stuff/index.ts" is export const a = 1;
  And file "stuff/a.ts" is import { a } from '.';
  When analyzing "tsconfig.json"
  Then the result is { "unusedExports": {} }

Scenario: Import '.' in subdir TSX'
  Given file "stuff/index.tsx" is export const a = 1;
  And file "stuff/a.ts" is import { a } from '.';
  When analyzing "tsconfig.json"
  Then the result is { "unusedExports": {} }

Scenario: Import './stuff/index'
  Given file "stuff/index.ts" is export const a = 1;
  And file "stuff/a.ts" is import { a } from './index';
  When analyzing "tsconfig.json"
  Then the result is { "unusedExports": {} }

Scenario: Import './stuff/index' TSX
  Given file "stuff/index.tsx" is export const a = 1;
  And file "stuff/a.ts" is import { a } from './index';
  When analyzing "tsconfig.json"
  Then the result is { "unusedExports": {} }

Scenario: Re-export of a default import from a folder index
  Given file "module/a.ts" is
    """
    const a = 1;
    export default a;
    """
  And file "module/index.ts" is
    """
    import a from './a';
    export { a };
    """
  And file "main.ts" is import { a } from './module';
  When analyzing "tsconfig.json"
  Then the result is { "unusedExports": {} }
