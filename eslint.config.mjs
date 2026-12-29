import eslint from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/',
      '**/node_modules/',
      '**/test-results/',
      '**/playwright-report/',
      // Local notes, not tracked in git.
      'my-docs/',
      // A built bundle, kept as the fixed reference the bench compares against.
      'packages/lantern-search/bench/reference/',
      // Written by scripts/stemmers/generate.mjs: Snowball's generated code and thin wrappers.
      'packages/lantern-search/src/stemmers/',
      // Downloaded sources.
      'packages/lantern-search/.cache/',
      // A consumer's file, which reads the declarations of the build. Linting runs before the
      // build, and scripts/check-package.mjs compiles the file after it.
      'packages/lantern-search/scripts/package-check/',
    ],
  },

  // JavaScript and TypeScript.
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
    },
  },

  // Type-aware rules for the library's TypeScript. They catch what the compiler does not, such as a promise that
  // nobody awaits.
  {
    files: ['packages/lantern-search/**/*.ts'],
    extends: [...tseslint.configs.recommendedTypeCheckedOnly],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // Code that runs in Node: tests, scripts, the bench and config files.
  {
    files: ['**/*.{ts,mjs}', 'packages/lantern-search/tests/**/*.js'],
    languageOptions: { globals: globals.node },
  },
  // Code that runs in a browser: the components, and the scripts of the pages they are tested on.
  {
    files: [
      'packages/lantern-search/src/ui/**/*.ts',
      'packages/lantern-search/tests/ui/pages/*.js',
      'docs/public/js/*.js',
    ],
    languageOptions: { globals: globals.browser },
  },

  // Which way the parts of the library may import. The core never imports the components: a site
  // that writes its own interface ships the core alone. The tokenizer stands alone, so that a site
  // build could run it, and the display code does not depend on the ranking.
  //
  // Nothing of the library imports MiniSearch's index (src/index/), the reference engine built on
  // it (src/reference.ts), or the saved form of an index (src/saved.ts), which is internal until
  // an index in parts. The tests and the bench reach them through the reference engine.
  {
    files: ['packages/lantern-search/src/**/*.ts'],
    ignores: ['packages/lantern-search/src/ui/**', 'packages/lantern-search/src/reference.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: ['**/ui/*', '**/ui', '**/index/*', '**/reference', '**/saved'] },
      ],
    },
  },
  {
    files: ['packages/lantern-search/src/reference.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['**/ui/*', '**/ui'] }] },
  },
  {
    files: ['packages/lantern-search/src/tokenizer/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['../*'] }] },
  },
  {
    files: ['packages/lantern-search/src/display/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            '**/ranking/*',
            '**/engine',
            '**/ui/*',
            '**/ui',
            '**/index/*',
            '**/reference',
            '**/saved',
          ],
        },
      ],
    },
  },
  // The components use the library as a site does, through its entry point. The build leaves that
  // one import in the built file, pointing at the library's own file.
  {
    files: ['packages/lantern-search/src/ui/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/index/*', '**/ranking/*', '**/display/*', '**/tokenizer/*'],
              message: 'Import from the entry point of the library, src/search.',
            },
            {
              regex: '^(\\.\\./)+(engine|options|types)$',
              message: 'Import from the entry point of the library, src/search.',
            },
          ],
        },
      ],
    },
  },

  // src/index/ is MiniSearch's code, copied without hand edits so that its behaviour stays what its
  // own tests pin. The library searched through it until the packed index (src/packed.ts), which
  // the tests and the bench now check against it. These are the rules it fails as copied. Turn one back on when the code it flags
  // is changed anyway.
  {
    files: ['packages/lantern-search/src/index/**/*.ts'],
    rules: {
      '@typescript-eslint/await-thenable': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-unnecessary-type-assertion': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      'no-prototype-builtins': 'off',
    },
  },

  // MiniSearch's own tests are written for Jest. Vitest provides the same globals, and
  // tests/setup/jest-shim.ts provides `jest`. They are copied without hand edits too.
  {
    files: ['packages/lantern-search/tests/index/**/*.js'],
    languageOptions: { globals: { ...globals.jest, ...globals.vitest } },
    rules: {
      '@typescript-eslint/no-unused-vars': 'off',
    },
  },
);
