/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/squint/',
  test: { environment: 'node' },
});
