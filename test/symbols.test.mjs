import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Parser, Language } from 'web-tree-sitter'
import { grammar, symbols } from '../src/symbols.js'
test('Tree-sitter separates declarations, usages and text across bundled grammars', async () => {
  await Parser.init()
  const parser = new Parser()
  try {
    for (const [ext, text] of Object.entries({
      ts: 'function work(){}; work(); // work',
      tsx: 'function work(){return <div/>}; work();',
      js: "const work = () => 1; work(); 'work'",
      go: 'package main\nfunc work(){ work() }',
      py: 'def work():\n    work()\n# work',
      java: 'class A { void work(){ work(); }}',
      rs: 'fn work() { work(); }',
      cpp: 'void work() { work(); }',
    })) {
      const lang = grammar('a.' + ext)
      parser.setLanguage(
        await Language.load('node_modules/@vscode/tree-sitter-wasm/wasm/tree-sitter-' + lang + '.wasm')
      )
      const defs = symbols(parser, text, 'work', false)
      assert.equal(defs.length, 1, lang)
      assert.equal(symbols(parser, text, 'work', true).length, 1, lang)
      assert.equal(text.split('\n')[defs[0].line - 1].slice(defs[0].column, defs[0].column + 4), 'work')
    }
  } finally {
    parser.delete()
  }
})
