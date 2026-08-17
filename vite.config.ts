/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/mobile_draw/',
  test: { environment: 'node' },
});
