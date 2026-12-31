import { Parser, Language } from 'web-tree-sitter'
import runtime from 'web-tree-sitter/web-tree-sitter.wasm?url'
import { symbols } from './symbols'

const grammars = import.meta.glob(
  '../node_modules/@vscode/tree-sitter-wasm/wasm/tree-sitter-{javascript,typescript,tsx,go,python,java,rust,cpp}.wasm',
  { eager: true, import: 'default', query: '?url' }
)
const languages = new Map()
const initialized = Parser.init({ locateFile: () => new URL(runtime, self.location.href).href })
self.onmessage = async ({ data: { language, text, word, uses } }) => {
  try {
    await initialized
    if (!languages.has(language)) {
      const url =
        grammars['../node_modules/@vscode/tree-sitter-wasm/wasm/tree-sitter-' + language + '.wasm']
      languages.set(language, await Language.load(new URL(url, self.location.href).href))
    }
    const parser = new Parser()
    try {
      parser.setLanguage(languages.get(language))
      self.postMessage({ items: symbols(parser, text, word, uses) })
    } finally {
      parser.delete()
    }
  } catch (error) {
    self.postMessage({ error: error.message })
  }
}
