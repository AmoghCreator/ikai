import * as esbuild from 'esbuild';

await esbuild.build({
  entryPoints: ['src/extension/index.ts'],
  bundle: true,
  outfile: 'dist/extension.js',
  external: ['vscode'],
  format: 'cjs',
  platform: 'node',
  target: 'node20',
  sourcemap: true,
});

console.log('VS Code extension built successfully.');
