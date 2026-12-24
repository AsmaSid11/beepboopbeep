import { defineConfig } from 'vitest/config'

// Measurements, not pass/fail tests: `npm run noise-report`.
export default defineConfig({
  test: {
    include: ['report/**/*.report.ts'],
    testTimeout: 600_000,
    maxWorkers: 3,
    reporters: [['default', { summary: false }]],
  },
})
