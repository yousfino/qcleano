import tseslint from 'typescript-eslint';

export default [
  { ignores: ['**/.next/**', '**/dist/**', '**/next-env.d.ts'] },
  ...tseslint.configs.recommended,
];
