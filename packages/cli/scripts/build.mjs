// Bundles src/cli.ts and the small part of the engine it uses into one file, dist/cli.js, so the published package
// has no runtime dependencies and works on its own. Run with: npm run build
import { build } from 'esbuild';
import { chmodSync } from 'node:fs';

await build({
  entryPoints: ['src/cli.ts'],
  outfile: 'dist/cli.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  legalComments: 'inline',
  logLevel: 'warning',
});
chmodSync('dist/cli.js', 0o755);
