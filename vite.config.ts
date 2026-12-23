import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const tagConfigurationPath = fileURLToPath(
  new URL('./config/tags.yaml', import.meta.url),
)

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
  plugins: [react(), tailwindcss(), publicTagConfiguration()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
