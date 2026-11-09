import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: false,
  outDir: 'dist',
  shims: true,
  noExternal: ['@taskair/crypto', '@taskair/crdt', '@taskair/types'],
});

