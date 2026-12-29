import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const rendererPackages = {
  group: ['three', 'three/*'],
  message: 'Only src/rendering may import three.js. Simulation code must run without a renderer.',
};
const rendererModules = {
  group: ['**/rendering/*', '**/ui/*'],
  message: 'Simulation modules must not depend on rendering or UI.',
};

export default tseslint.config(
  { ignores: ['dist', 'public/world', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/rendering/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: [rendererPackages] }] },
  },
  {
    files: [
      'src/{core,geography,world,roads,vehicles,physics,environment,camera,gameplay}/**/*.ts',
      'scripts/**/*.ts',
      'world-data/**/*.ts',
    ],
    rules: {
      'no-restricted-imports': ['error', { patterns: [rendererPackages, rendererModules] }],
    },
  },
);
