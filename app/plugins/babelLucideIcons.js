const fs = require('node:fs')
const path = require('node:path')

// The lucide-react-native index loads all ~2000 icons at startup, which was almost half of the app's JavaScript
// modules. This rewrites `import { Film } from 'lucide-react-native'` to `import Film from 'lucide-react-native/icons/film'`.
const index = path.join(__dirname, '../node_modules/lucide-react-native/dist/esm/lucide-react-native.mjs')
const files = {}
for (const [, names, file] of fs.readFileSync(index, 'utf8').matchAll(/export \{ (.+) \} from '\.\/icons\/(.+)\.mjs'/g)) {
  for (const [, name] of names.matchAll(/default as (\w+)/g)) files[name] = file
}

module.exports = ({ types: t }) => ({
  visitor: {
    ImportDeclaration(importPath) {
      const { node } = importPath
      if (node.source.value !== 'lucide-react-native' || node.importKind === 'type') return
      const isIcon = (s) => t.isImportSpecifier(s) && s.importKind !== 'type' && files[s.imported.name]
      const icons = node.specifiers.filter(isIcon)
      if (!icons.length) return
      const single = icons.map((s) =>
        t.importDeclaration([t.importDefaultSpecifier(t.identifier(s.local.name))], t.stringLiteral(`lucide-react-native/icons/${files[s.imported.name]}`)),
      )
      // Types such as LucideIcon stay on the index import; TypeScript removes it.
      const rest = node.specifiers.filter((s) => !isIcon(s))
      importPath.replaceWithMultiple(rest.length ? [...single, t.importDeclaration(rest, node.source)] : single)
    },
  },
})
