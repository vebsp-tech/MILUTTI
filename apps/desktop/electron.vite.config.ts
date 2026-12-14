import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'
import { cpSync, existsSync } from 'fs'

import type { Plugin } from 'vite'

const sharedAlias = {
  '@milutti/shared': resolve(__dirname, '../../packages/shared/src/index.ts'),
  '@milutti/engine': resolve(__dirname, '../../packages/engine/src/index.ts')
}

const copyResources = (): Plugin => ({
  name: 'copy-resources',
  closeBundle(): void {
    const src = resolve(__dirname, 'resources')
    if (existsSync(src)) {
      cpSync(src, resolve(__dirname, 'out/resources'), { recursive: true })
    }
  }
})

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin({ exclude: ['@milutti/shared', '@milutti/engine'] }), copyResources()],
    resolve: { alias: sharedAlias },
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/main/index.ts') }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin({ exclude: ['@milutti/shared'] })],
    resolve: { alias: sharedAlias },
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/preload/index.ts') }
      }
    }
  },
  renderer: {
    plugins: [react()],
    resolve: { alias: sharedAlias },
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/renderer/index.html') }
      }
    }
  }
})
