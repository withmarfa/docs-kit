import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    server: 'src/server.ts',
    mdx: 'src/mdx.ts',
    config: 'src/config.ts',
    'page-limits': 'src/page-limits.ts',
    vite: 'src/vite.ts',
  },
  format: 'esm',
  platform: 'node',
  fixedExtension: false,
  dts: true,
  clean: true,
});
