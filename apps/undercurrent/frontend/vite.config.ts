import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    projects: [
      { extends: true, test: { name: 'dom', environment: 'jsdom', exclude: [...configDefaults.exclude, 'layout/**'] } },
      { extends: true, test: { name: 'layout', environment: 'node', include: ['layout/**/*.test.ts'] } },
    ],
  },
});
