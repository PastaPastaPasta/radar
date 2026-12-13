import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { lingui } from '@lingui/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import { compactCatalogs } from './build/catalogs'
import { chunkGroups } from './build/chunk-groups'
import { dashhqAssets } from './build/dashhq-assets'
import { fixtureWorker } from './build/fixture-worker'
import { routePreload } from './build/route-preload'
import { sdkSplit } from './build/sdk-split'
import { securityHeaders } from './build/security-headers'
import { serviceWorker } from './build/service-worker'
import { hyphenProxy } from './src/data/hyphen/dev-proxy'

function appVersion(): string {
  const sha = process.env.GITHUB_SHA
  if (sha) return sha.slice(0, 12)
  try {
    return execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { encoding: 'utf8' }).trim()
  } catch {
    return 'dev'
  }
}

export default defineConfig(({ mode }) => {
  const fixtures = loadEnv(mode, process.cwd(), 'VITE_').VITE_DATA_MODE === 'fixtures'
  const groups = chunkGroups()
  return {
    define: { __APP_VERSION__: JSON.stringify(appVersion()) },
    plugins: [
      tanstackRouter({ target: 'react', autoCodeSplitting: true }),
      react({ babel: { plugins: ['@lingui/babel-plugin-lingui-macro'] } }),
      lingui(),
      compactCatalogs(),
      tailwindcss(),
      dashhqAssets(),
      securityHeaders(),
      fixtureWorker(fixtures),
      sdkSplit({ fixtures }),
      serviceWorker(),
      routePreload(),
      groups.plugin,
    ],
    resolve: {
      alias: [
        { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
        {
          find: /^react-remove-scroll-bar$/,
          replacement: fileURLToPath(new URL('./src/app/remove-scroll-bar.ts', import.meta.url)),
        },
      ],
    },
    worker: { format: 'es', plugins: () => [sdkSplit({ fixtures })] },
    server: { proxy: fixtures ? undefined : hyphenProxy() },
    preview: { proxy: fixtures ? undefined : hyphenProxy() },
    build: {
      manifest: true,
      // A few shared chunks per area instead of one per set of pages that share code (build/chunk-groups.ts).
      rollupOptions: {
        output: { manualChunks: groups.manualChunks, onlyExplicitManualChunks: true },
      },
    },
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}', 'build/**/*.test.ts'],
      setupFiles: ['src/test/setup.ts'],
      testTimeout: 30000,
    },
  }
})
