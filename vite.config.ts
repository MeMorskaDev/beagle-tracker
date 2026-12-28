import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

const tagConfigurationPath = fileURLToPath(
  new URL('./config/tags.yaml', import.meta.url),
)
const contentSecurityPolicyPath = fileURLToPath(
  new URL('./config/content-security-policy.txt', import.meta.url),
)

function contentSecurityPolicy(): Plugin {
  return {
    name: 'beagle-content-security-policy',
    // Vite's development server injects inline scripts and HMR websockets that
    // are intentionally incompatible with the strict production policy. The
    // deployed build always receives the meta policy; verify:release checks it.
    apply: 'build',
    transformIndexHtml(html) {
      const policy = readFileSync(contentSecurityPolicyPath, 'utf8').trim()
      const marker = '<!-- content-security-policy -->'
      if (!html.includes(marker)) {
        this.error('index.html is missing the content-security-policy marker')
      }
      return html.replace(
        marker,
        `<meta http-equiv="Content-Security-Policy" content="${policy}" />`,
      )
    },
  }
}

function publicTagConfiguration(): Plugin {
  return {
    name: 'beagle-public-tag-configuration',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const requestPath = request.url?.split('?')[0]
        const basePath = server.config.base
        if (
          requestPath !== `${basePath}config/tags.yaml` &&
          requestPath !== '/config/tags.yaml'
        ) {
          return next()
        }

        try {
          response.statusCode = 200
          response.setHeader('Content-Type', 'application/yaml; charset=utf-8')
          response.setHeader('Cache-Control', 'no-cache')
          response.end(readFileSync(tagConfigurationPath, 'utf8'))
        } catch (error) {
          next(
            error instanceof Error
              ? error
              : new Error('Tag configuration unavailable.'),
          )
        }
      })
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'config/tags.yaml',
        source: readFileSync(tagConfigurationPath, 'utf8'),
      })
    },
  }
}

export default defineConfig({
  base: '/beagle-tracker/',
  plugins: [
    react(),
    tailwindcss(),
    publicTagConfiguration(),
    contentSecurityPolicy(),
    VitePWA({
      // Updates wait for an explicit, safety-checked user confirmation.
      registerType: 'prompt',
      injectRegister: false,
      strategies: 'generateSW',
      includeManifestIcons: false,
      manifestFilename: 'manifest.webmanifest',
      manifest: {
        name: 'Beagle — Gut-health tracker',
        short_name: 'Beagle',
        description: 'A calm, private place to track gut-health observations.',
        lang: 'en',
        dir: 'ltr',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        orientation: 'portrait-primary',
        theme_color: '#e9f3f0',
        background_color: '#f5f8f7',
        categories: ['health', 'lifestyle'],
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Explicit allowlist: application shell, public YAML configuration,
        // manifest and public icons only. No runtime caching routes are added.
        globPatterns: [
          'index.html',
          'assets/**/*.{js,css}',
          'config/tags.yaml',
          'favicon.svg',
          'icons/*.png',
        ],
        globIgnores: ['**/*.map'],
        navigateFallback: 'index.html',
        navigateFallbackAllowlist: [/^\/beagle-tracker\/(?:index\.html)?$/],
        inlineWorkboxRuntime: true,
        clientsClaim: true,
        skipWaiting: false,
        cleanupOutdatedCaches: true,
        runtimeCaching: [],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
