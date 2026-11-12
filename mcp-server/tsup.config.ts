import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: false,
  outDir: 'dist',
  shims: true,
  noExternal: ['@ziphro/crypto', '@ziphro/crdt', '@ziphro/types', '@modelcontextprotocol/sdk'],
});

