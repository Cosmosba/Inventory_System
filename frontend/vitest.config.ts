import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

/**
 * Tests: tests/**\/*.test.ts(x), same path aliases as the app. Unit tests run in
 * Node; component tests opt into jsdom with `// @vitest-environment jsdom`.
 */
export default defineConfig((configEnv) =>
  mergeConfig(
    viteConfig(configEnv),
    defineConfig({
      test: {
        include: ['tests/**/*.test.{ts,tsx}'],
        environment: 'node',
        setupFiles: ['tests/support/componentTestSetup.ts'],
      },
    }),
  ),
)
