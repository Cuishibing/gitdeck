// Syntactic candidates only. Keep ambiguous declarations instead of choosing a
// receiver or scope without type information.
export function grammar(path) {
  return {
    js: 'javascript',
    jsx: 'javascript',
    cjs: 'javascript',
    mjs: 'javascript',
    ts: 'typescript',
    mts: 'typescript',
    cts: 'typescript',
    tsx: 'tsx',
    go: 'go',
    py: 'python',
    java: 'java',
    rs: 'rust',
    c: 'cpp',
    h: 'cpp',
    cpp: 'cpp',
    hpp: 'cpp',
    cc: 'cpp',
  }[path.split('.').pop().toLowerCase()]
}
const names = new Set([
  'identifier',
  'field_identifier',
  'type_identifier',
  'property_identifier',
  'shorthand_property_identifier',
  'shorthand_property_identifier_pattern',
  'namespace_identifier',
  'private_property_identifier',
])
function definition(node) {
  const parent = node.parent
  if (!parent) return false
  const type = parent.type
  if (
    parent.childForFieldName('name')?.id === node.id &&
    /(_definition|_declaration|_declarator|_spec|_signature|_item|_parameter|_variant|_clause)$/.test(
      type
    )
  )
    return true
  if (['parameters', 'formal_parameters', 'lambda_parameters', 'type_parameters'].includes(type))
    return true
  if (type === 'expression_list' && parent.parent?.type === 'short_var_declaration')
    return parent.parent.childForFieldName('left')?.id === parent.id
  if (type === 'assignment' && parent.childForFieldName('left')?.id === node.id) return true
  if (type === 'pair' && parent.childForFieldName('key')?.id === node.id) return true
  if (
    ['parameter', 'let_declaration'].includes(type) &&
    parent.childForFieldName('pattern')?.id === node.id
  )
    return true
  return parent.childForFieldName('declarator')?.id === node.id
}
export function symbols(parser, text, word, uses) {
  const tree = parser.parse(text)
  try {
    const result = [],
      lines = text.split('\n')
    const cursor = tree.walk()
    try {
      do {
        const node = cursor.currentNode
        if (names.has(node.type) && (!word || node.text === word) && definition(node) !== uses) {
          const { row, column } = node.startPosition
          result.push({ line: row + 1, column, name: node.text, label: lines[row].trim().slice(0, 180) })
          if (result.length >= 500) break
        }
        if (cursor.gotoFirstChild()) continue
        while (!cursor.gotoNextSibling()) if (!cursor.gotoParent()) return result
      } while (true)
      return result
    } finally {
      cursor.delete()
    }
  } finally {
    tree.delete()
  }
}
