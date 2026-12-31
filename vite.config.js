import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The upstream runtime also targets Node and can load Emscripten modules
// containing embedded JavaScript. GitDeck only ships local, pure Wasm grammars.
function extensionParser() {
  return {
    name: 'gitdeck-browser-parser',
    enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('/web-tree-sitter/web-tree-sitter.js')) return
      return code.replaceAll(
        /(?:await import\("(?:fs\/promises|module)"\)|eval\(func\))/g,
        '(() => { throw new Error("Unsupported Tree-sitter runtime feature") })()'
      )
    },
  }
}

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es', plugins: () => [extensionParser()] },
  build: { rollupOptions: { output: { manualChunks: { highlight: ['highlight.js/lib/common'] } } } },
})
